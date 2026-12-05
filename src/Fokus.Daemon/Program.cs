using System.Runtime.InteropServices;
using Fokus.Core;
using Fokus.Vakt;

// Fokus-vakten for macOS.
//   fokus-vakt                    kjør vakten (startes av launchd som root)
//   fokus-vakt --rens             fjern Fokus sin blokk fra /etc/hosts (brukes ved avinstallering)
//   fokus-vakt --kan-avinstallere avslutter med kode 3 hvis en streng økt pågår

var paths = Paths.Mac();

if (args.Contains("--rens"))
{
    Guard.CleanHosts(paths.HostsFile);
    return 0;
}

if (args.Contains("--kan-avinstallere"))
{
    try
    {
        var data = new Store(paths.DataFile).Load();
        var block = new Engine(data, new SystemClock()).ComputeBlock(DateTime.Now);
        if (block.Active && block.Strict)
        {
            Console.WriteLine($"Streng økt pågår til {block.Until:HH:mm}");
            return 3;
        }
    }
    catch { }
    return 0;
}

// Utvidelsen legges ved siden av dataene, så Chrome/Edge kan laste den inn
try { ExtensionFiles.WriteTo(Path.Combine(paths.DataDir, "Nettleserutvidelse")); } catch { }

using var cts = new CancellationTokenSource();
using var term = PosixSignalRegistration.Create(PosixSignal.SIGTERM, ctx => { ctx.Cancel = true; cts.Cancel(); });
using var intr = PosixSignalRegistration.Create(PosixSignal.SIGINT, ctx => { ctx.Cancel = true; cts.Cancel(); });
new Guard(paths).Run(cts.Token);
return 0;
