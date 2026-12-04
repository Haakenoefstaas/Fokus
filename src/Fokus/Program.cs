using Fokus.Oppsett;
using Fokus.Vakt;

namespace Fokus;

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        var command = args.Length > 0 ? args[0].ToLowerInvariant() : "";

        switch (command)
        {
            case "--vakt":
                // Bakgrunnsvakten (kjører som SYSTEM, startet av Oppgaveplanleggeren)
                using (var mutex = new Mutex(true, @"Global\FokusVakt", out bool first))
                {
                    if (!first) return 0;
                    new Guard(Paths.Windows()).Run(CancellationToken.None);
                }
                return 0;

            case "--installer":
            case "--avinstaller":
            case "--start-vakt":
                if (!Native.IsAdmin()) return Native.RunElevated(string.Join(' ', args)) ?? 1;
                return command switch
                {
                    "--installer" => Installer.Install(KeepPid(args)),
                    "--avinstaller" => Installer.Uninstall(),
                    _ => Installer.StartGuard(),
                };

            default:
                return RunApp(startHidden: command == "--tray");
        }
    }

    /// <summary>«--behold 1234»: prosessen som startet oppdateringen skal ikke drepes.</summary>
    private static int? KeepPid(string[] args)
    {
        var i = Array.IndexOf(args, "--behold");
        return i >= 0 && i + 1 < args.Length && int.TryParse(args[i + 1], out var pid) ? pid : null;
    }

    private static int RunApp(bool startHidden)
    {
        // Bare ett Fokus-vindu: åpner du appen igjen, kommer det eksisterende vinduet fram
        using var single = new Mutex(true, @"Local\FokusApp", out bool first);
        using var show = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\FokusApp.Vis");
        if (!first && Environment.GetCommandLineArgs().Contains("--etter-oppdatering"))
        {
            // Den gamle versjonen avslutter akkurat nå – vent på at den slipper taket
            try { first = single.WaitOne(TimeSpan.FromSeconds(15)); }
            catch (AbandonedMutexException) { first = true; }
        }
        if (!first)
        {
            show.Set();
            return 0;
        }

        ApplicationConfiguration.Initialize();
        var target = Launcher.EnsureReady();
        if (target == null) return 0;

        using var window = new AppWindow(target, startHidden);
        var listener = new Thread(() =>
        {
            while (show.WaitOne())
            {
                try { window.BeginInvoke((Action)window.ShowFromTray); } catch { }
            }
        }) { IsBackground = true };
        listener.Start();
        Application.Run(window);
        return 0;
    }
}
