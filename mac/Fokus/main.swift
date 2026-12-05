// Fokus for macOS
//
// Et vanlig AppKit-vindu med gjennomsiktig tittellinje (trafikklysene ligger over engen) og
// en WKWebView som viser det samme grensesnittet som på Windows. Bakgrunnsvakten (fokus-vakt)
// kjører som root via launchd og gjør selve blokkeringen.

import Cocoa
import WebKit
import UserNotifications

let port = 47615
let dataDir = "/Library/Application Support/Fokus"
let installedDaemon = dataDir + "/bin/fokus-vakt"
let installedVersionFile = dataDir + "/bin/version"
let tokenFile = dataDir + "/token.txt"
let extensionDir = dataDir + "/Nettleserutvidelse"
let repo = "Haakenoefstaas/fokus"

var appVersion: String {
    Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.0.0"
}

// MARK: - Små hjelpere

@discardableResult
func alert(_ title: String, _ text: String, buttons: [String] = ["OK"], style: NSAlert.Style = .informational) -> Int {
    let a = NSAlert()
    a.messageText = title
    a.informativeText = text
    a.alertStyle = style
    for b in buttons { a.addButton(withTitle: b) }
    NSApp.activate(ignoringOtherApps: true)
    return a.runModal().rawValue - NSApplication.ModalResponse.alertFirstButtonReturn.rawValue
}

/// Sjekker om vakten svarer på http://127.0.0.1:47615/api/ping
func ping(timeout: TimeInterval = 1.5) -> Bool {
    guard let url = URL(string: "http://127.0.0.1:\(port)/api/ping") else { return false }
    var req = URLRequest(url: url)
    req.timeoutInterval = timeout
    let sem = DispatchSemaphore(value: 0)
    var ok = false
    URLSession.shared.dataTask(with: req) { _, res, _ in
        ok = (res as? HTTPURLResponse)?.statusCode == 200
        sem.signal()
    }.resume()
    _ = sem.wait(timeout: .now() + timeout + 0.5)
    return ok
}

func waitForPing(seconds: Double) -> Bool {
    let end = Date().addingTimeInterval(seconds)
    while Date() < end {
        if ping() { return true }
        Thread.sleep(forTimeInterval: 0.4)
    }
    return false
}

/// Kjører et skript som administrator. macOS spør om passordet ditt.
func runAsAdmin(_ script: String, args: [String]) -> (ok: Bool, message: String) {
    func q(_ s: String) -> String { "'" + s.replacingOccurrences(of: "'", with: "'\\''") + "'" }
    let shell = (["/bin/bash", q(script)] + args.map(q)).joined(separator: " ")
    let escaped = shell.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
    let source = "do shell script \"\(escaped)\" with administrator privileges"
    var error: NSDictionary?
    let result = NSAppleScript(source: source)?.executeAndReturnError(&error)
    if let error = error {
        let code = error[NSAppleScript.errorNumber] as? Int ?? 0
        if code == -128 { return (false, "avbrutt") }
        return (false, error[NSAppleScript.errorMessage] as? String ?? "ukjent feil")
    }
    return (true, result?.stringValue ?? "")
}

// MARK: - Bakgrunnsvakten

enum Daemon {
    static var resources: String { Bundle.main.resourcePath ?? "" }

    static var installedVersion: String? {
        try? String(contentsOfFile: installedVersionFile, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Sørger for at vakten er installert, oppdatert og kjører. Returnerer false hvis brukeren sa nei.
    static func ensureRunning() -> Bool {
        let upToDate = installedVersion == appVersion
        if upToDate && waitForPing(seconds: 2) { return true }

        let first = installedVersion == nil
        let text = first
            ? "Fokus trenger en liten bakgrunnstjeneste som blokkerer apper og nettsider under fokusøktene dine.\n\nmacOS ber om passordet ditt for å installere den."
            : upToDate
                ? "Bakgrunnstjenesten svarer ikke. Fokus prøver å starte den på nytt.\n\nmacOS ber om passordet ditt."
                : "Bakgrunnstjenesten må oppdateres til versjon \(appVersion).\n\nmacOS ber om passordet ditt."
        if alert(first ? "Velkommen til Fokus 🌱" : "Fokus", text, buttons: [first ? "Installer" : "Fortsett", "Avbryt"]) != 0 {
            return false
        }
        let r = runAsAdmin(resources + "/install.sh", args: [resources, appVersion])
        if !r.ok {
            if r.message != "avbrutt" { alert("Installasjonen feilet", r.message, style: .warning) }
            return false
        }
        if !waitForPing(seconds: 20) {
            alert("Fokus", "Bakgrunnstjenesten startet ikke. Se loggen i \(dataDir)/fokus.log.", style: .warning)
            return false
        }
        return true
    }

    static func uninstall() {
        let keep = alert("Avinstaller Fokus?",
                         "Bakgrunnstjenesten fjernes, og alle blokkeringer oppheves. Deretter kan du flytte Fokus.app til papirkurven.",
                         buttons: ["Avinstaller, behold historikken", "Avinstaller og slett alt", "Avbryt"], style: .warning)
        if keep == 2 { return }
        let r = runAsAdmin(resources + "/uninstall.sh", args: [keep == 1 ? "slett" : "behold"])
        if r.ok {
            alert("Fokus er avinstallert", "Du kan nå flytte Fokus.app fra Programmer til papirkurven.")
            NSApp.terminate(nil)
        } else if r.message.contains("Streng") {
            alert("Streng økt pågår", r.message + "\n\nDu kan avinstallere når den er ferdig. Hold ut! 💪", style: .warning)
        } else if r.message != "avbrutt" {
            alert("Avinstalleringen feilet", r.message, style: .warning)
        }
    }
}

// MARK: - Dra vinduet i toppen

/// Et gjennomsiktig felt øverst som gjør at vinduet kan flyttes (og dobbeltklikk zoomer), som i andre Mac-apper.
final class DragStrip: NSView {
    override var mouseDownCanMoveWindow: Bool { true }
    override func mouseUp(with event: NSEvent) {
        if event.clickCount == 2 { window?.performZoom(nil) }
    }
}

// MARK: - Appen

final class AppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate, NSWindowDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var statusItem: NSStatusItem!
    var token = ""
    var pollTimer: Timer?
    var lastSession: String?
    var lastRecord: String?
    var sessionEnd: Date?
    var sessionName: String?
    var latestRelease: (version: String, url: String)?

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()
        guard Daemon.ensureRunning() else { NSApp.terminate(nil); return }
        token = (try? String(contentsOfFile: tokenFile, encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        buildWindow()
        buildStatusItem()
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
        pollTimer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.tick() }
        checkForUpdate(silent: true)
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showWindow()
        return true
    }

    // Lukker du vinduet, blir Fokus værende i menylinjen
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    // MARK: Vindu

    func buildWindow() {
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1240, height: 820),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                          backing: .buffered, defer: false)
        window.title = "Fokus"
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = NSColor(red: 0.07, green: 0.08, blue: 0.10, alpha: 1)
        window.minSize = NSSize(width: 860, height: 600)
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.center()
        window.setFrameAutosaveName("FokusHovedvindu")

        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "fokus")
        web = WKWebView(frame: .zero, configuration: config)
        web.setValue(false, forKey: "drawsBackground")
        web.navigationDelegate = self
        web.allowsMagnification = false

        let container = NSView()
        web.translatesAutoresizingMaskIntoConstraints = false
        container.addSubview(web)
        let strip = DragStrip()
        strip.translatesAutoresizingMaskIntoConstraints = false
        container.addSubview(strip)
        NSLayoutConstraint.activate([
            web.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            web.topAnchor.constraint(equalTo: container.topAnchor),
            web.bottomAnchor.constraint(equalTo: container.bottomAnchor),
            strip.leadingAnchor.constraint(equalTo: container.leadingAnchor, constant: 80),
            strip.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            strip.topAnchor.constraint(equalTo: container.topAnchor),
            strip.heightAnchor.constraint(equalToConstant: 28),
        ])
        window.contentView = container

        let url = URL(string: "http://127.0.0.1:\(port)/?app=1&mac=1#t=\(token)")!
        web.load(URLRequest(url: url))
        showWindow()
    }

    func showWindow() {
        window?.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    // Lenker til andre nettsider åpnes i nettleseren
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = action.request.url, url.host != "127.0.0.1", action.navigationType == .linkActivated {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    // MARK: Meldinger fra grensesnittet

    func post(_ message: String) {
        guard let data = try? JSONSerialization.data(withJSONObject: [message]),
              let json = String(data: data, encoding: .utf8) else { return }
        web?.evaluateJavaScript("window.__fokusHost && window.__fokusHost(\(json)[0])", completionHandler: nil)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let msg = message.body as? String else { return }
        let parts = msg.split(separator: ":", maxSplits: 1).map(String.init)
        let arg = parts.count > 1 ? parts[1] : ""
        switch parts[0] {
        case "ready":
            post("version:" + appVersion)
            post("autostart:" + (LoginItem.enabled ? "1" : "0"))
            if let r = latestRelease { post("update:available:" + r.version) }
        case "autostart":
            LoginItem.set(arg == "1")
            post("autostart:" + (LoginItem.enabled ? "1" : "0"))
        case "update-check":
            checkForUpdate(silent: false)
        case "update-install":
            if let r = latestRelease, let url = URL(string: r.url) { NSWorkspace.shared.open(url) }
        case "ext-folder":
            NSWorkspace.shared.selectFile(nil, inFileViewerRootedAtPath: extensionDir)
        case "ext-copy":
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(extensionDir, forType: .string)
            post("ext:copied")
        case "ext-open":
            let app = arg == "edge" ? "Microsoft Edge" : "Google Chrome"
            let page = arg == "edge" ? "edge://extensions" : "chrome://extensions"
            let p = Process()
            p.executableURL = URL(fileURLWithPath: "/usr/bin/open")
            p.arguments = ["-a", app, page]
            do { try p.run() } catch { alert("Fokus", "Fant ikke \(app).") }
        case "close":
            window.performClose(nil)
        default:
            break
        }
    }

    // MARK: Menylinjen (ikon ved klokka)

    func buildStatusItem() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            let image = NSImage(systemSymbolName: "leaf.fill", accessibilityDescription: "Fokus")
            image?.isTemplate = true
            button.image = image
            button.imagePosition = .imageLeading
            button.font = NSFont.monospacedDigitSystemFont(ofSize: 12, weight: .medium)
        }
        let menu = NSMenu()
        menu.addItem(withTitle: "Åpne Fokus", action: #selector(openFromMenu), keyEquivalent: "")
        menu.addItem(.separator())
        menu.addItem(withTitle: "Avslutt Fokus-vinduet", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "")
        statusItem.menu = menu
    }

    @objc func openFromMenu() { showWindow() }

    func tick() {
        if let end = sessionEnd {
            let left = max(0, Int(end.timeIntervalSinceNow.rounded(.up)))
            let h = left / 3600, m = (left % 3600) / 60, s = left % 60
            statusItem?.button?.title = h > 0 ? String(format: " %d:%02d:%02d", h, m, s) : String(format: " %02d:%02d", m, s)
        } else {
            statusItem?.button?.title = ""
        }
        if Int(Date().timeIntervalSince1970) % 4 == 0 { poll() }
    }

    func poll() {
        guard let url = URL(string: "http://127.0.0.1:\(port)/api/status") else { return }
        var req = URLRequest(url: url)
        req.setValue(token, forHTTPHeaderField: "X-Fokus-Token")
        req.timeoutInterval = 3
        URLSession.shared.dataTask(with: req) { [weak self] data, _, _ in
            guard let self = self, let data = data,
                  let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
            DispatchQueue.main.async { self.handleStatus(root) }
        }.resume()
    }

    func handleStatus(_ root: [String: Any]) {
        let session = root["session"] as? [String: Any]
        let last = root["last"] as? [String: Any]
        let sessionId = session?["id"] as? String
        let recordId = last?["id"] as? String
        sessionName = session?["name"] as? String
        if let endText = session?["plannedEnd"] as? String {
            sessionEnd = Self.parseDate(endText)
        } else {
            sessionEnd = nil
        }

        let first = lastSession == nil && lastRecord == nil
        let windowActive = window?.isKeyWindow == true && NSApp.isActive
        if !first && !windowActive {
            if let id = sessionId, id != lastSession, session?["kind"] as? String == "Scheduled" {
                notify("Planlagt økt har startet", "«\(sessionName ?? "")». Distraksjonene er blokkert.")
            }
            if let rec = recordId, rec != lastRecord, rec == lastSession, last?["completed"] as? Bool == true {
                let xp = last?["xp"] as? Int ?? 0
                let flowers = last?["flowersPlanted"] as? Int ?? 0
                notify("Økt fullført 🌸", "«\(last?["name"] as? String ?? "")»: +\(xp) XP og \(flowers) \(flowers == 1 ? "ny blomst" : "nye blomster") på engen.")
            }
        }
        lastSession = sessionId ?? "-"
        lastRecord = recordId ?? "-"
    }

    static func parseDate(_ s: String) -> Date? {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: s) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: s)
    }

    func notify(_ title: String, _ body: String) {
        let c = UNMutableNotificationContent()
        c.title = title
        c.body = body
        c.sound = .default
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: UUID().uuidString, content: c, trigger: nil))
    }

    // MARK: Oppdateringer

    func checkForUpdate(silent: Bool) {
        guard let url = URL(string: "https://api.github.com/repos/\(repo)/releases/latest") else { return }
        var req = URLRequest(url: url)
        req.setValue("Fokus-mac/\(appVersion)", forHTTPHeaderField: "User-Agent")
        URLSession.shared.dataTask(with: req) { [weak self] data, _, _ in
            guard let self = self else { return }
            var found: (String, String)?
            if let data = data, let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
               let tag = root["tag_name"] as? String, let page = root["html_url"] as? String {
                let v = tag.trimmingCharacters(in: CharacterSet(charactersIn: "vV"))
                if Self.isNewer(v, than: appVersion) { found = (v, page) }
            }
            DispatchQueue.main.async {
                if let f = found {
                    self.latestRelease = (f.0, f.1)
                    self.post("update:available:" + f.0)
                } else if !silent {
                    self.post("update:none")
                }
            }
        }.resume()
    }

    static func isNewer(_ a: String, than b: String) -> Bool {
        let x = a.split(separator: ".").map { Int($0) ?? 0 }, y = b.split(separator: ".").map { Int($0) ?? 0 }
        for i in 0..<max(x.count, y.count) {
            let p = i < x.count ? x[i] : 0, q = i < y.count ? y[i] : 0
            if p != q { return p > q }
        }
        return false
    }

    // MARK: Menyer

    func buildMenu() {
        let main = NSMenu()

        let appItem = NSMenuItem()
        let app = NSMenu()
        app.addItem(withTitle: "Om Fokus", action: #selector(about), keyEquivalent: "")
        app.addItem(withTitle: "Se etter oppdateringer …", action: #selector(menuCheckUpdate), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Avinstaller Fokus …", action: #selector(menuUninstall), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Skjul Fokus", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let others = app.addItem(withTitle: "Skjul andre", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        others.keyEquivalentModifierMask = [.command, .option]
        app.addItem(withTitle: "Vis alle", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Avslutt Fokus", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = app
        main.addItem(appItem)

        let editItem = NSMenuItem()
        let edit = NSMenu(title: "Rediger")
        edit.addItem(withTitle: "Angre", action: Selector(("undo:")), keyEquivalent: "z")
        edit.addItem(withTitle: "Gjør om", action: Selector(("redo:")), keyEquivalent: "Z")
        edit.addItem(.separator())
        edit.addItem(withTitle: "Klipp ut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "Kopier", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "Lim inn", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "Merk alt", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = edit
        main.addItem(editItem)

        let windowItem = NSMenuItem()
        let win = NSMenu(title: "Vindu")
        win.addItem(withTitle: "Minimer", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        win.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        win.addItem(withTitle: "Lukk", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        windowItem.submenu = win
        main.addItem(windowItem)
        NSApp.windowsMenu = win

        NSApp.mainMenu = main
    }

    @objc func about() {
        NSApp.orderFrontStandardAboutPanel(options: [
            .applicationName: "Fokus",
            .applicationVersion: appVersion,
            .credits: NSAttributedString(string: "Blokker distraksjoner og la blomsterengen vokse.\ngithub.com/\(repo)"),
        ])
        NSApp.activate(ignoringOtherApps: true)
    }

    @objc func menuCheckUpdate() {
        showWindow()
        checkForUpdate(silent: false)
    }

    @objc func menuUninstall() { Daemon.uninstall() }
}

// MARK: - Start ved innlogging (LaunchAgent i ~/Library/LaunchAgents)

enum LoginItem {
    static var plistPath: String { NSHomeDirectory() + "/Library/LaunchAgents/no.fokus.app.plist" }
    static var enabled: Bool { FileManager.default.fileExists(atPath: plistPath) }

    static func set(_ on: Bool) {
        if on {
            let exe = Bundle.main.bundlePath
            let plist: [String: Any] = [
                "Label": "no.fokus.app",
                "ProgramArguments": ["/usr/bin/open", "-g", "-j", exe],
                "RunAtLoad": true,
            ]
            try? FileManager.default.createDirectory(atPath: (plistPath as NSString).deletingLastPathComponent, withIntermediateDirectories: true)
            (plist as NSDictionary).write(toFile: plistPath, atomically: true)
        } else {
            try? FileManager.default.removeItem(atPath: plistPath)
        }
    }
}

// MARK: - Start

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
