using System.Diagnostics;
using System.Text.RegularExpressions;

namespace Fokus.Vakt;

public record ProcInfo(string Name, string Description);

/// <summary>Plattformspesifikke ting: prosesser og DNS.</summary>
public static class Platform
{
    /// <summary>Prosesser som aldri skal drepes, uansett hva som står i blokklistene.</summary>
    private static readonly HashSet<string> Protected = new(StringComparer.OrdinalIgnoreCase)
    {
        "system", "idle", "registry", "smss", "csrss", "wininit", "winlogon", "services", "lsass", "lsaiso",
        "svchost", "explorer", "dwm", "fontdrvhost", "sihost", "taskhostw", "ctfmon", "conhost", "cmd",
        "powershell", "pwsh", "taskmgr", "searchhost", "startmenuexperiencehost", "shellexperiencehost",
        "runtimebroker", "securityhealthservice", "msmpeng", "fokus", "dotnet",
        "msedge", "msedgewebview2", // Fokus-vinduet kjører i Edge
        // macOS
        "launchd", "kernel_task", "WindowServer", "loginwindow", "Finder", "Dock", "SystemUIServer", "ControlCenter",
        "NotificationCenter", "Spotlight", "coreaudiod", "fokus-vakt", "com.apple.WebKit.WebContent",
        "com.apple.WebKit.Networking", "com.apple.WebKit.GPU",
    };

    public static bool IsProtected(string name) => Protected.Contains(name);

    private static Regex ToRegex(string pattern) =>
        new("^" + Regex.Escape(pattern).Replace(@"\*", ".*").Replace(@"\?", ".") + "$",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    /// <summary>Dreper alle brukerprosesser som matcher mønstrene. Returnerer navnene på appene som ble stoppet.</summary>
    public static List<string> KillMatching(IReadOnlyList<string> patterns, Action<string> log)
    {
        var killed = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (patterns.Count == 0) return killed.ToList();
        var regexes = patterns
            .Where(p => p.Replace("*", "").Replace("?", "").Length >= 2)
            .Select(ToRegex).ToList();
        if (regexes.Count == 0) return killed.ToList();

        foreach (var p in Process.GetProcesses())
        {
            using (p)
            {
                try
                {
                    var name = p.ProcessName;
                    if (IsProtected(name) || p.Id == Environment.ProcessId) continue;
                    if (OperatingSystem.IsWindows() && p.SessionId == 0) continue; // aldri tjenester
                    if (!regexes.Any(r => r.IsMatch(name))) continue;
                    p.Kill(entireProcessTree: true);
                    killed.Add(name);
                }
                catch (Exception e)
                {
                    log($"Klarte ikke stoppe {SafeName(p)}: {e.Message}");
                }
            }
        }
        return killed.ToList();
    }

    private static string SafeName(Process p)
    {
        try { return p.ProcessName; } catch { return "?"; }
    }

    /// <summary>Programmer som kjører i brukerens økt, til «velg app»-listen.</summary>
    public static List<ProcInfo> UserProcesses()
    {
        var result = new Dictionary<string, ProcInfo>(StringComparer.OrdinalIgnoreCase);
        foreach (var p in Process.GetProcesses())
        {
            using (p)
            {
                try
                {
                    var name = p.ProcessName;
                    if (IsProtected(name) || result.ContainsKey(name)) continue;
                    if (OperatingSystem.IsWindows() && p.SessionId == 0) continue;
                    string desc = "";
                    if (OperatingSystem.IsMacOS())
                    {
                        // Bare ekte programmer (…/Navn.app/Contents/MacOS/…), ikke hundrevis av systemprosesser
                        string? path = null;
                        try { path = p.MainModule?.FileName; } catch { }
                        var i = path?.IndexOf(".app/Contents/MacOS/", StringComparison.Ordinal) ?? -1;
                        if (path == null || i < 0 || path.Contains("/System/", StringComparison.Ordinal)) continue;
                        desc = Path.GetFileName(path[..i]);
                    }
                    else
                    {
                        try { desc = p.MainModule?.FileVersionInfo.FileDescription ?? ""; } catch { }
                    }
                    result[name] = new ProcInfo(name, string.IsNullOrWhiteSpace(desc) ? name : desc.Trim());
                }
                catch { }
            }
        }
        return result.Values.OrderBy(p => p.Description, StringComparer.OrdinalIgnoreCase).ToList();
    }

    public static void FlushDns()
    {
        if (OperatingSystem.IsWindows()) RunHidden("ipconfig", "/flushdns", 10_000);
        else if (OperatingSystem.IsMacOS())
        {
            RunHidden("/usr/bin/dscacheutil", "-flushcache", 10_000);
            RunHidden("/usr/bin/killall", "-HUP mDNSResponder", 10_000);
        }
    }

    public static (int ExitCode, string Output) RunHidden(string file, string args, int timeoutMs = 30_000)
    {
        var psi = new ProcessStartInfo(file, args)
        {
            CreateNoWindow = true,
            UseShellExecute = false,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        using var p = Process.Start(psi)!;
        var stdout = p.StandardOutput.ReadToEndAsync();
        var stderr = p.StandardError.ReadToEndAsync();
        if (!p.WaitForExit(timeoutMs)) { try { p.Kill(true); } catch { } return (-1, "tidsavbrudd"); }
        return (p.ExitCode, stdout.Result + stderr.Result);
    }
}
