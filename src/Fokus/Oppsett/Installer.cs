using System.Diagnostics;
using System.Runtime.Versioning;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using Fokus.Core;
using Fokus.Vakt;
using Microsoft.Win32;

namespace Fokus.Oppsett;

/// <summary>
/// Installerer Fokus: kopierer programmet til Program Files (så det ikke kan byttes ut uten admin),
/// registrerer vakten som en planlagt oppgave som kjører som SYSTEM ved oppstart, og lager snarveier.
/// </summary>
[SupportedOSPlatform("windows")]
public static class Installer
{
    public const string TaskName = @"Fokus\Vakt";
    private const string UninstallKey = @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Fokus";

    public static string InstallDir =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Fokus");
    public static string InstalledExe => Path.Combine(InstallDir, "Fokus.exe");
    public static string ExtensionDir => Path.Combine(InstallDir, "Nettleserutvidelse");
    private static string StartMenuShortcut =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonPrograms), "Fokus.lnk");

    public static int Install(int? keepPid = null)
    {
        var self = Environment.ProcessPath!;
        var paths = Paths.Windows();
        try
        {
            // 1. Stopp en eventuell gammel vakt
            Platform.RunHidden("schtasks", $"/End /TN \"{TaskName}\"");
            KillInstalledProcesses(keepPid);

            // 2. Kopier programmet
            Directory.CreateDirectory(InstallDir);
            foreach (var old in Directory.GetFiles(InstallDir, "*.gammel")) { try { File.Delete(old); } catch { } }
            if (!SamePath(self, InstalledExe)) CopyWithRetry(self, InstalledExe);
            try { ExtensionFiles.WriteTo(ExtensionDir); } catch { /* ikke kritisk */ }

            // 3. Datamappe som bare admin og SYSTEM kan skrive til
            Directory.CreateDirectory(paths.DataDir);
            LockDownDataDir(paths.DataDir);

            // 4. Planlagt oppgave
            var xmlPath = Path.Combine(Path.GetTempPath(), "fokus-vakt.xml");
            File.WriteAllText(xmlPath, TaskXml(InstalledExe), Encoding.Unicode);
            var (code, output) = Platform.RunHidden("schtasks", $"/Create /TN \"{TaskName}\" /XML \"{xmlPath}\" /F");
            try { File.Delete(xmlPath); } catch { }
            if (code != 0) throw new Exception("Klarte ikke registrere vakten: " + output.Trim());
            Platform.RunHidden("schtasks", $"/Run /TN \"{TaskName}\"");

            // 5. Snarvei og oppføring i «Apper og funksjoner»
            CreateShortcut(StartMenuShortcut, InstalledExe);
            RegisterUninstaller();
            return 0;
        }
        catch (Exception e)
        {
            Native.Error("Installasjonen feilet:\n\n" + e.Message);
            return 1;
        }
    }

    public static int Uninstall()
    {
        var paths = Paths.Windows();

        // Streng modus: ingen avinstallering midt i en låst økt
        try
        {
            var data = new Store(paths.DataFile).Load();
            var block = new Engine(data, new SystemClock()).ComputeBlock(DateTime.Now);
            if (block.Active && block.Strict)
            {
                Native.Warn($"En streng økt pågår til {block.Until:HH:mm}.\n\nDu kan avinstallere Fokus etter det. Hold ut! 💪");
                return 1;
            }
        }
        catch { }

        var answer = Native.AskYesNoCancel(
            "Vil du avinstallere Fokus?\n\n" +
            "Ja = avinstaller, men behold historikk, XP og prestasjoner\n" +
            "Nei = avinstaller og slett alt\n" +
            "Avbryt = ikke avinstaller");
        if (answer == Native.IDCANCEL) return 1;
        bool deleteData = answer == Native.IDNO;

        Platform.RunHidden("schtasks", $"/End /TN \"{TaskName}\"");
        Platform.RunHidden("schtasks", $"/Delete /TN \"{TaskName}\" /F");
        Platform.RunHidden("schtasks", "/Delete /TN \"Fokus\" /F"); // tom mappe, feiler stille
        KillInstalledProcesses();

        try { Guard.CleanHosts(paths.HostsFile); } catch { }
        try { File.Delete(StartMenuShortcut); } catch { }
        try { using var run = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", writable: true); run?.DeleteValue("Fokus", false); } catch { }
        try { Registry.LocalMachine.DeleteSubKeyTree(UninstallKey, throwOnMissingSubKey: false); } catch { }
        if (deleteData) { try { Directory.Delete(paths.DataDir, recursive: true); } catch { } }

        // Programmet kan ikke slette seg selv mens det kjører, så la cmd gjøre det etter at vi har avsluttet
        if (SamePath(Environment.ProcessPath!, InstalledExe))
        {
            Process.Start(new ProcessStartInfo("cmd.exe",
                $"/c ping -n 3 127.0.0.1 >nul & rmdir /s /q \"{InstallDir}\"")
            { CreateNoWindow = true, UseShellExecute = false });
        }
        else
        {
            try { Directory.Delete(InstallDir, recursive: true); } catch { }
        }

        Native.Info("Fokus er avinstallert.");
        return 0;
    }

    /// <summary>Starter vakten hvis den er installert men ikke kjører.</summary>
    public static int StartGuard()
    {
        var (code, output) = Platform.RunHidden("schtasks", $"/Run /TN \"{TaskName}\"");
        if (code != 0) Native.Error("Klarte ikke starte vakten:\n\n" + output.Trim());
        return code;
    }

    // ------------------------------------------------------------------ Hjelpere

    private static void KillInstalledProcesses(int? keepPid = null)
    {
        foreach (var p in Process.GetProcessesByName("Fokus"))
        {
            using (p)
            {
                try
                {
                    if (p.Id == Environment.ProcessId || p.Id == keepPid) continue;
                    // Vakten (SYSTEM) kan vi ikke lese stien til – den skal drepes.
                    // Andre Fokus-prosesser (f.eks. den som startet oss) får leve hvis de kjører fra et annet sted.
                    string? path = null;
                    try { path = p.MainModule?.FileName; } catch { }
                    if (path != null && !SamePath(path, InstalledExe)) continue;
                    p.Kill(true);
                    p.WaitForExit(5000);
                }
                catch { }
            }
        }
    }

    private static void CopyWithRetry(string from, string to)
    {
        for (int i = 0; ; i++)
        {
            try { File.Copy(from, to, overwrite: true); return; }
            catch (IOException) when (i < 6)
            {
                // En kjørende exe kan ikke overskrives, men den kan gis nytt navn
                if (File.Exists(to))
                {
                    try { File.Move(to, to + "." + DateTime.Now.Ticks + ".gammel"); continue; } catch { }
                }
                Thread.Sleep(500);
            }
        }
    }

    public static bool SamePath(string a, string b) =>
        string.Equals(Path.GetFullPath(a), Path.GetFullPath(b), StringComparison.OrdinalIgnoreCase);

    private static void LockDownDataDir(string dir)
    {
        var sec = new DirectorySecurity();
        sec.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
        var inherit = InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit;
        sec.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null),
            FileSystemRights.FullControl, inherit, PropagationFlags.None, AccessControlType.Allow));
        sec.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null),
            FileSystemRights.FullControl, inherit, PropagationFlags.None, AccessControlType.Allow));
        sec.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.BuiltinUsersSid, null),
            FileSystemRights.ReadAndExecute, inherit, PropagationFlags.None, AccessControlType.Allow));
        new DirectoryInfo(dir).SetAccessControl(sec);
    }

    private static string TaskXml(string exe) => $"""
        <?xml version="1.0" encoding="UTF-16"?>
        <Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
          <RegistrationInfo>
            <Description>Fokus: blokkerer distraksjoner under fokusøkter.</Description>
          </RegistrationInfo>
          <Triggers>
            <BootTrigger><Enabled>true</Enabled></BootTrigger>
          </Triggers>
          <Principals>
            <Principal id="Author">
              <UserId>S-1-5-18</UserId>
              <RunLevel>HighestAvailable</RunLevel>
            </Principal>
          </Principals>
          <Settings>
            <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
            <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
            <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
            <AllowHardTerminate>true</AllowHardTerminate>
            <StartWhenAvailable>true</StartWhenAvailable>
            <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
            <IdleSettings>
              <StopOnIdleEnd>false</StopOnIdleEnd>
              <RestartOnIdle>false</RestartOnIdle>
            </IdleSettings>
            <AllowStartOnDemand>true</AllowStartOnDemand>
            <Enabled>true</Enabled>
            <Hidden>false</Hidden>
            <RunOnlyIfIdle>false</RunOnlyIfIdle>
            <WakeToRun>false</WakeToRun>
            <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
            <Priority>7</Priority>
            <RestartOnFailure>
              <Interval>PT1M</Interval>
              <Count>999</Count>
            </RestartOnFailure>
          </Settings>
          <Actions Context="Author">
            <Exec>
              <Command>{System.Security.SecurityElement.Escape(exe)}</Command>
              <Arguments>--vakt</Arguments>
            </Exec>
          </Actions>
        </Task>
        """;

    private static void CreateShortcut(string lnk, string target)
    {
        static string Q(string s) => s.Replace("'", "''");
        var script =
            $"$s=(New-Object -ComObject WScript.Shell).CreateShortcut('{Q(lnk)}');" +
            $"$s.TargetPath='{Q(target)}';$s.WorkingDirectory='{Q(Path.GetDirectoryName(target)!)}';" +
            $"$s.Description='Fokus - blokker distraksjoner';$s.Save()";
        Platform.RunHidden("powershell.exe", $"-NoProfile -NonInteractive -Command \"{script}\"");
    }

    private static void RegisterUninstaller()
    {
        using var key = Registry.LocalMachine.CreateSubKey(UninstallKey);
        key.SetValue("DisplayName", "Fokus");
        key.SetValue("DisplayVersion", Guard.Version);
        key.SetValue("Publisher", "Fokus");
        key.SetValue("DisplayIcon", InstalledExe);
        key.SetValue("InstallLocation", InstallDir);
        key.SetValue("UninstallString", $"\"{InstalledExe}\" --avinstaller");
        key.SetValue("NoModify", 1, RegistryValueKind.DWord);
        key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        key.SetValue("EstimatedSize", (int)(new FileInfo(InstalledExe).Length / 1024), RegistryValueKind.DWord);
    }
}
