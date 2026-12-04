using System.Diagnostics;
using System.Net.Http.Headers;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Text.Json;
using Fokus.Oppsett;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

namespace Fokus;

/// <summary>
/// Fokus-vinduet. Ett eget vindu (og ikon i oppgavelinjen) med egen tittellinje tegnet i appen.
/// Grensesnittet vises med WebView2 (Edge-motoren som er innebygd i Windows).
/// Når vinduet lukkes, lever Fokus videre som et ikon ved klokka og gir varsler.
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class AppWindow : Form
{
    private readonly WebView2 _web = new();
    private readonly AppTarget _target;
    private readonly NotifyIcon _tray;
    private readonly System.Windows.Forms.Timer _poll = new() { Interval = 5000 };
    private readonly HttpClient _http = new(new HttpClientHandler { UseProxy = false }) { Timeout = TimeSpan.FromSeconds(4) };
    private bool _startHidden;
    private bool _exiting;
    private bool _toldAboutTray;
    private string? _lastSession;
    private string? _lastRecord;

    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";

    public AppWindow(AppTarget target, bool startHidden)
    {
        _target = target;
        _startHidden = startHidden;

        Text = "Fokus";
        Icon = AppIcon.Load();
        BackColor = Color.FromArgb(16, 19, 24);
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.Sizable;
        AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(LogicalToDeviceUnits(1240), LogicalToDeviceUnits(820));
        MinimumSize = new Size(LogicalToDeviceUnits(860), LogicalToDeviceUnits(600));

        _web.Dock = DockStyle.Fill;
        _web.DefaultBackgroundColor = BackColor;
        Controls.Add(_web);

        var menu = new ContextMenuStrip();
        menu.Items.Add("Åpne Fokus", null, (_, _) => ShowFromTray());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Lukk Fokus-vinduet helt", null, (_, _) => ExitApp());
        _tray = new NotifyIcon { Icon = Icon, Text = "Fokus", Visible = true, ContextMenuStrip = menu };
        _tray.DoubleClick += (_, _) => ShowFromTray();
        _tray.BalloonTipClicked += (_, _) => ShowFromTray();

        _http.DefaultRequestHeaders.Add("X-Fokus-Token", target.Token);
        _poll.Tick += async (_, _) => await PollAsync();
        _poll.Start();

        Load += async (_, _) => await InitWebAsync();
        Resize += (_, _) => Post(WindowState == FormWindowState.Maximized ? "window:max" : "window:normal");
    }

    // ------------------------------------------------------------------ Egen tittellinje

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        Native.StyleWindow(Handle);
        // Be Windows regne ut rammen på nytt, så WndProc under fjerner tittellinjen
        Native.SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0,
            Native.SWP_FRAMECHANGED | Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOZORDER);
    }

    protected override void WndProc(ref Message m)
    {
        // Fjern Windows sin tittellinje, men behold kantene (så vinduet kan endre størrelse og «snappe»)
        if (m.Msg == Native.WM_NCCALCSIZE && m.WParam != IntPtr.Zero)
        {
            var before = Marshal.PtrToStructure<Native.NCCALCSIZE_PARAMS>(m.LParam);
            int top = before.Rgrc0.Top;
            base.WndProc(ref m);
            var after = Marshal.PtrToStructure<Native.NCCALCSIZE_PARAMS>(m.LParam);
            after.Rgrc0.Top = top + (Native.IsZoomed(Handle) ? Native.FrameThickness(Handle) : 0);
            Marshal.StructureToPtr(after, m.LParam, false);
            m.Result = IntPtr.Zero;
            return;
        }
        base.WndProc(ref m);
    }

    protected override void SetVisibleCore(bool value)
    {
        if (_startHidden)
        {
            _startHidden = false;
            if (!IsHandleCreated) CreateHandle();
            value = false;
            _ = InitWebAsync();
        }
        base.SetVisibleCore(value);
    }

    // ------------------------------------------------------------------ WebView2

    private bool _webStarted;

    private async Task InitWebAsync()
    {
        if (_webStarted) return;
        _webStarted = true;
        try
        {
            var dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Fokus", "WebView2");
            var env = await CoreWebView2Environment.CreateAsync(null, dataDir);
            await _web.EnsureCoreWebView2Async(env);
            var core = _web.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.WebMessageReceived += OnWebMessage;
            core.NewWindowRequested += (_, e) =>
            {
                e.Handled = true;
                try { Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true }); } catch { }
            };
            core.Navigate(_target.Url);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            Native.Error("Fokus trenger «Microsoft Edge WebView2 Runtime», som vanligvis følger med Windows.\n\nLast den ned fra Microsoft og prøv igjen.");
            ExitApp();
        }
        catch (Exception ex)
        {
            Native.Error("Klarte ikke å åpne Fokus-vinduet:\n\n" + ex.Message);
            ExitApp();
        }
    }

    private void Post(string message)
    {
        try { _web.CoreWebView2?.PostWebMessageAsString(message); } catch { }
    }

    private void OnWebMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string msg;
        try { msg = e.TryGetWebMessageAsString(); } catch { return; }
        var parts = msg.Split(':', 2);
        var arg = parts.Length > 1 ? parts[1] : "";
        switch (parts[0])
        {
            case "ready":
                Post(WindowState == FormWindowState.Maximized ? "window:max" : "window:normal");
                Post("autostart:" + (AutostartEnabled() ? "1" : "0"));
                Post("version:" + Updater.CurrentVersion);
                _ = CheckForUpdateAsync(silent: true);
                break;
            case "drag":
                Native.ReleaseCapture();
                Native.SendMessage(Handle, Native.WM_NCLBUTTONDOWN, (IntPtr)Native.HTCAPTION, IntPtr.Zero);
                break;
            case "min": WindowState = FormWindowState.Minimized; break;
            case "max": WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized; break;
            case "close": Close(); break;
            case "autostart": SetAutostart(arg == "1"); Post("autostart:" + (AutostartEnabled() ? "1" : "0")); break;
            case "update-check": _ = CheckForUpdateAsync(silent: false); break;
            case "ext-folder":
                try { Process.Start(new ProcessStartInfo("explorer.exe", $"\"{Installer.ExtensionDir}\"") { UseShellExecute = true }); } catch { }
                break;
            case "ext-copy":
                try { Clipboard.SetText(Installer.ExtensionDir); Post("ext:copied"); } catch { }
                break;
            case "ext-open":
                OpenExtensionsPage(arg);
                break;
            case "update-install": _ = InstallUpdateAsync(); break;
        }
    }

    // ------------------------------------------------------------------ Nettleserutvidelsen

    private static void OpenExtensionsPage(string browser)
    {
        string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        string[] paths = browser == "edge"
            ? new[] { Path.Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"), Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe") }
            : new[] { Path.Combine(pf, @"Google\Chrome\Application\chrome.exe"), Path.Combine(pf86, @"Google\Chrome\Application\chrome.exe"), Path.Combine(local, @"Google\Chrome\Application\chrome.exe") };
        var exe = paths.FirstOrDefault(File.Exists);
        if (exe == null) { Native.Info(browser == "edge" ? "Fant ikke Microsoft Edge." : "Fant ikke Google Chrome."); return; }
        try { Process.Start(new ProcessStartInfo(exe, browser == "edge" ? "edge://extensions" : "chrome://extensions") { UseShellExecute = false }); } catch { }
    }

    // ------------------------------------------------------------------ Oppgavelinje og varsler

    public void ShowFromTray()
    {
        Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
        Native.SetForegroundWindow(Handle);
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!_exiting && e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            Hide();
            if (!_toldAboutTray)
            {
                _toldAboutTray = true;
                _tray.ShowBalloonTip(4000, "Fokus er fortsatt her",
                    "Blokkeringen og timeplanen fortsetter. Klikk på blomsten ved klokka for å åpne Fokus igjen.", ToolTipIcon.None);
            }
            return;
        }
        base.OnFormClosing(e);
    }

    private void ExitApp()
    {
        _exiting = true;
        _poll.Stop();
        _tray.Visible = false;
        _tray.Dispose();
        Close();
        Application.Exit();
    }

    private bool WindowActive => Visible && WindowState != FormWindowState.Minimized && ContainsFocus;

    private async Task PollAsync()
    {
        try
        {
            using var doc = JsonDocument.Parse(await _http.GetStringAsync($"http://127.0.0.1:{_target.Port}/api/status"));
            var root = doc.RootElement;
            string? sessionId = null, sessionName = null, kind = null;
            if (root.TryGetProperty("session", out var s) && s.ValueKind == JsonValueKind.Object)
            {
                sessionId = s.GetProperty("id").GetString();
                sessionName = s.GetProperty("name").GetString();
                kind = s.GetProperty("kind").GetString();
            }
            string? recId = null;
            JsonElement last = default;
            if (root.TryGetProperty("last", out last) && last.ValueKind == JsonValueKind.Object) recId = last.GetProperty("id").GetString();

            bool first = _lastSession == null && _lastRecord == null;
            if (!first && !WindowActive)
            {
                if (sessionId != null && sessionId != _lastSession && kind == "Scheduled")
                    _tray.ShowBalloonTip(5000, "Planlagt økt har startet", $"«{sessionName}». Distraksjonene er blokkert.", ToolTipIcon.None);
                if (recId != null && recId != _lastRecord && recId == _lastSession)
                {
                    var name = last.GetProperty("name").GetString();
                    if (last.GetProperty("completed").GetBoolean())
                    {
                        var xp = last.GetProperty("xp").GetInt32();
                        var flowers = last.GetProperty("flowersPlanted").GetInt32();
                        _tray.ShowBalloonTip(6000, "Økt fullført",
                            $"«{name}»: +{xp} XP og {flowers} {(flowers == 1 ? "ny blomst" : "nye blomster")} på engen.", ToolTipIcon.None);
                    }
                }
            }
            _lastSession = sessionId ?? "-";
            _lastRecord = recId ?? "-";
            _tray.Text = sessionName != null ? Truncate($"Fokus – {sessionName}", 63) : "Fokus";
        }
        catch { /* vakten svarer ikke akkurat nå – prøver igjen om litt */ }
    }

    private static string Truncate(string s, int max) => s.Length <= max ? s : s[..(max - 1)] + "…";

    // ------------------------------------------------------------------ Autostart

    private static bool AutostartEnabled()
    {
        using var key = Registry.CurrentUser.OpenSubKey(RunKey);
        return key?.GetValue("Fokus") != null;
    }

    private static void SetAutostart(bool on)
    {
        using var key = Registry.CurrentUser.CreateSubKey(RunKey);
        if (on) key.SetValue("Fokus", $"\"{Installer.InstalledExe}\" --tray");
        else key.DeleteValue("Fokus", throwOnMissingValue: false);
    }

    // ------------------------------------------------------------------ Oppdateringer

    private Updater.Release? _available;

    private async Task CheckForUpdateAsync(bool silent)
    {
        try
        {
            _available = await Updater.CheckAsync();
            if (_available != null) Post($"update:available:{_available.Version}");
            else if (!silent) Post("update:none");
        }
        catch (Exception ex)
        {
            if (!silent) Post("update:error:" + ex.Message);
        }
    }

    private async Task InstallUpdateAsync()
    {
        if (_available == null) return;
        try
        {
            Post("update:downloading");
            var file = await Updater.DownloadAsync(_available);
            Post("update:installing");
            var code = Native.RunElevated($"--installer --behold {Environment.ProcessId}", file);
            if (code != 0) { Post("update:error:Installasjonen ble avbrutt."); return; }
            Process.Start(new ProcessStartInfo(Installer.InstalledExe, "--etter-oppdatering") { UseShellExecute = false });
            ExitApp();
        }
        catch (Exception ex)
        {
            Post("update:error:" + ex.Message);
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _poll.Dispose();
            _http.Dispose();
            _tray.Dispose();
        }
        base.Dispose(disposing);
    }
}

[SupportedOSPlatform("windows")]
internal static class AppIcon
{
    public static Icon Load()
    {
        using var s = typeof(AppIcon).Assembly.GetManifestResourceStream("fokus.ico");
        return s != null ? new Icon(s) : SystemIcons.Application;
    }
}
