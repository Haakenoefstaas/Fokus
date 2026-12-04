using Fokus.Vakt;

// Utviklermodus: dotnet run --project src/Fokus.Dev -- [mappe] [port]
//                dotnet run --project src/Fokus.Dev -- --utvidelse <mappe>   (legger ut nettleserutvidelsen)
if (args.Length == 2 && args[0] == "--utvidelse")
{
    ExtensionFiles.WriteTo(args[1]);
    Console.WriteLine($"Utvidelsen er lagt i {Path.GetFullPath(args[1])}");
    return;
}

// Kjører vakten med egen datamappe og en falsk hosts-fil, så du kan teste uten å røre den ekte installasjonen.
var dir = args.Length > 0 ? args[0] : "fokus-dev";
var port = args.Length > 1 && int.TryParse(args[1], out var p) ? p : Paths.DefaultPort + 1;
var paths = Paths.Development(dir, port);
var guard = new Guard(paths);
using var cts = new CancellationTokenSource();
Console.CancelKeyPress += (_, e) => { e.Cancel = true; cts.Cancel(); };

var thread = new Thread(() => guard.Run(cts.Token)) { IsBackground = true };
AppDomain.CurrentDomain.ProcessExit += (_, _) => { try { cts.Cancel(); thread.Join(3000); } catch { } };
thread.Start();
while (guard.Token.Length == 0 && thread.IsAlive) Thread.Sleep(50);

Console.WriteLine($"\nFokus kjører i utviklermodus. Data: {paths.DataDir}");
Console.WriteLine($"Åpne i nettleseren: http://127.0.0.1:{port}/#t={guard.Token}\nCtrl+C for å stoppe.\n");
thread.Join();
