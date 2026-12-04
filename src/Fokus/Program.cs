using Fokus.Oppsett;
using Fokus.Vakt;

namespace Fokus;

public static class Program
{
    public static int Main(string[] args)
    {
        var command = args.Length > 0 ? args[0].ToLowerInvariant() : "";

        // Utviklermodus fungerer på alle operativsystemer, uten admin:
        //   dotnet run --project src/Fokus -- --dev [mappe] [port]
        if (command == "--dev") return RunDev(args);

        if (!OperatingSystem.IsWindows())
        {
            Console.Error.WriteLine("Fokus kjører på Windows. Bruk --dev for å teste på andre systemer.");
            return 1;
        }

        switch (command)
        {
            case "--vakt":
                using (var mutex = new Mutex(true, @"Global\FokusVakt", out bool first))
                {
                    if (!first) return 0; // en vakt kjører allerede
                    new Guard(Paths.Windows()).Run(CancellationToken.None);
                }
                return 0;

            case "--installer":
            case "--avinstaller":
            case "--start-vakt":
                if (!Native.IsAdmin()) return Native.RunElevated(command) ?? 1;
                return command switch
                {
                    "--installer" => Installer.Install(),
                    "--avinstaller" => Installer.Uninstall(),
                    _ => Installer.StartGuard(),
                };

            default:
                return Launcher.Run();
        }
    }

    private static int RunDev(string[] args)
    {
        var dir = args.Length > 1 ? args[1] : "fokus-dev";
        var port = args.Length > 2 && int.TryParse(args[2], out var p) ? p : Paths.DefaultPort + 1;
        var paths = Paths.Development(dir, port);
        var guard = new Guard(paths);
        Thread? thread = null;
        using var cts = new CancellationTokenSource();
        Console.CancelKeyPress += (_, e) => { e.Cancel = true; cts.Cancel(); };
        AppDomain.CurrentDomain.ProcessExit += (_, _) => { try { cts.Cancel(); thread?.Join(3000); } catch { } };

        thread = new Thread(() => guard.Run(cts.Token)) { IsBackground = true };
        thread.Start();
        while (guard.Token.Length == 0 && thread.IsAlive) Thread.Sleep(50);

        var url = $"http://127.0.0.1:{port}/#t={guard.Token}";
        Console.WriteLine($"\nFokus kjører i utviklermodus. Data: {paths.DataDir}\nÅpne: {url}\nCtrl+C for å stoppe.\n");
        if (OperatingSystem.IsWindows() && !args.Contains("--no-open")) Launcher.OpenAppWindow(url);
        thread.Join();
        return 0;
    }
}
