using System.Diagnostics;
using System.Runtime.Versioning;
using System.Security.Cryptography;
using Fokus.Vakt;

namespace Fokus.Oppsett;

/// <summary>
/// Det som skjer når du dobbeltklikker Fokus.exe: installer ved behov, sjekk at vakten lever,
/// og åpne appen i et eget vindu.
/// </summary>
[SupportedOSPlatform("windows")]
public static class Launcher
{
    public static int Run()
    {
        var paths = Paths.Windows();
        var self = Environment.ProcessPath!;
        bool running = Ping(paths.Port);
        bool installed = File.Exists(Installer.InstalledExe);

        if (!installed)
        {
            if (!Native.Ask(
                    "Velkommen til Fokus! 🌱\n\n" +
                    "Fokus må installeres én gang. Den legger inn en liten bakgrunnsvakt som blokkerer " +
                    "apper og nettsider under fokusøktene dine.\n\n" +
                    "Windows vil spørre om administratortilgang. Installere nå?"))
                return 0;
            if (Native.RunElevated("--installer") != 0) return 1;
            running = WaitForPing(paths.Port, TimeSpan.FromSeconds(20));
        }
        else if (!Installer.SamePath(self, Installer.InstalledExe) && !SameFile(self, Installer.InstalledExe))
        {
            if (Native.Ask("Du har åpnet en annen versjon av Fokus enn den som er installert.\n\nOppdatere til denne versjonen?"))
            {
                if (Native.RunElevated("--installer") == 0)
                    running = WaitForPing(paths.Port, TimeSpan.FromSeconds(20));
            }
        }

        if (!running)
        {
            if (!Native.Ask("Fokus-vakten kjører ikke. Starte den nå? (krever administrator)")) return 1;
            Native.RunElevated("--start-vakt");
            if (!WaitForPing(paths.Port, TimeSpan.FromSeconds(20)))
            {
                Native.Error($"Vakten svarer ikke. Se loggen i\n{paths.LogFile}\n\neller prøv å installere på nytt.");
                return 1;
            }
        }

        string token;
        try { token = File.ReadAllText(paths.TokenFile).Trim(); }
        catch (Exception e)
        {
            Native.Error("Fant ikke nøkkelen til vakten:\n" + e.Message);
            return 1;
        }

        OpenAppWindow($"http://127.0.0.1:{paths.Port}/#t={token}");
        return 0;
    }

    public static bool Ping(int port)
    {
        try
        {
            using var http = new HttpClient(new HttpClientHandler { UseProxy = false }) { Timeout = TimeSpan.FromSeconds(2) };
            return http.GetAsync($"http://127.0.0.1:{port}/api/ping").Result.IsSuccessStatusCode;
        }
        catch { return false; }
    }

    private static bool WaitForPing(int port, TimeSpan timeout)
    {
        var sw = Stopwatch.StartNew();
        while (sw.Elapsed < timeout)
        {
            if (Ping(port)) return true;
            Thread.Sleep(500);
        }
        return false;
    }

    private static bool SameFile(string a, string b)
    {
        try
        {
            using var fa = File.OpenRead(a);
            using var fb = File.OpenRead(b);
            if (fa.Length != fb.Length) return false;
            return SHA256.HashData(fa).AsSpan().SequenceEqual(SHA256.HashData(fb));
        }
        catch { return true; } // usikker: ikke mas om oppdatering
    }

    /// <summary>Åpner appen i Edge (eller Chrome) i «app-modus»: eget vindu uten adresselinje og faner.</summary>
    public static void OpenAppWindow(string url)
    {
        string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var candidates = new[]
        {
            Path.Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(pf, @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(pf86, @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(local, @"Google\Chrome\Application\chrome.exe"),
        };
        var browser = candidates.FirstOrDefault(File.Exists);
        if (browser != null)
        {
            Process.Start(new ProcessStartInfo(browser, $"--app=\"{url}\" --window-size=1280,860") { UseShellExecute = false });
        }
        else
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        }
    }
}
