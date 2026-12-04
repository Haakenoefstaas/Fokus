using System.Diagnostics;
using System.Runtime.Versioning;
using System.Security.Cryptography;
using Fokus.Vakt;

namespace Fokus.Oppsett;

/// <summary>Hvor appvinduet skal koble seg til.</summary>
public record AppTarget(string Url, string Token, int Port);

/// <summary>
/// Det som skjer når Fokus startes: installer eller oppdater ved behov, sørg for at vakten lever,
/// og finn nøkkelen appen trenger for å snakke med den.
/// </summary>
[SupportedOSPlatform("windows")]
public static class Launcher
{
    /// <summary>Returnerer null hvis appen skal avslutte (f.eks. fordi den installerte versjonen er startet i stedet).</summary>
    public static AppTarget? EnsureReady()
    {
        var paths = Paths.Windows();
        var self = Environment.ProcessPath!;
        bool installed = File.Exists(Installer.InstalledExe);
        bool runningInstalled = Installer.SamePath(self, Installer.InstalledExe);

        if (!installed)
        {
            if (!Native.Ask(
                    "Velkommen til Fokus!\n\n" +
                    "Fokus må installeres én gang. Den legger inn en liten bakgrunnsvakt som blokkerer " +
                    "apper og nettsider under fokusøktene dine.\n\n" +
                    "Windows vil spørre om administratortilgang. Installere nå?"))
                return null;
            if (Native.RunElevated("--installer") != 0) return null;
            return StartInstalledAndQuit();
        }

        if (!runningInstalled && !SameFile(self, Installer.InstalledExe))
        {
            if (Native.Ask("Du har åpnet en annen versjon av Fokus enn den som er installert.\n\nInstallere denne versjonen?"))
            {
                if (Native.RunElevated("--installer") == 0) return StartInstalledAndQuit();
            }
        }

        if (!WaitForPing(paths.Port, TimeSpan.FromSeconds(3)))
        {
            if (!Native.Ask("Fokus-vakten kjører ikke. Starte den nå? (krever administrator)")) return null;
            Native.RunElevated("--start-vakt");
            if (!WaitForPing(paths.Port, TimeSpan.FromSeconds(20)))
            {
                Native.Error($"Vakten svarer ikke. Se loggen i\n{paths.LogFile}\n\neller prøv å installere på nytt.");
                return null;
            }
        }

        string token;
        try { token = File.ReadAllText(paths.TokenFile).Trim(); }
        catch (Exception e)
        {
            Native.Error("Fant ikke nøkkelen til vakten:\n" + e.Message);
            return null;
        }
        return new AppTarget($"http://127.0.0.1:{paths.Port}/?app=1#t={token}", token, paths.Port);
    }

    /// <summary>Appen skal alltid kjøre fra Program Files, så ikonet i oppgavelinjen blir det samme hver gang.</summary>
    private static AppTarget? StartInstalledAndQuit()
    {
        try { Process.Start(new ProcessStartInfo(Installer.InstalledExe, "--etter-oppdatering") { UseShellExecute = false }); }
        catch (Exception e) { Native.Error("Fokus er installert, men klarte ikke å starte:\n" + e.Message); }
        return null;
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
            Thread.Sleep(400);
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
}
