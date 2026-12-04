using System.Security.Cryptography;
using System.Text;
using Fokus.Core;

namespace Fokus.Vakt;

/// <summary>
/// Bakgrunnsvakten. Kjører som SYSTEM, sjekker hvert 2. sekund, lukker blokkerte apper,
/// holder hosts-filen oppdatert og serverer appen på http://127.0.0.1:47615.
/// </summary>
public class Guard
{
    private readonly object _gate = new();
    private readonly AutoResetEvent _wake = new(false);
    private readonly Paths _paths;
    private readonly Store _store;
    private Engine _engine = null!;
    private BlockState _block = BlockState.None;
    private DateTime _lastSave = DateTime.MinValue;
    private string? _lastHostsError;

    public string Token { get; private set; } = "";
    public DateTime ExtensionSeen { get; set; }
    private readonly Dictionary<string, DateTime> _siteAttempts = new();
    public Paths Paths => _paths;
    public static string Version => typeof(Guard).Assembly.GetName().Version?.ToString(3) ?? "0.0.0";

    public Guard(Paths paths)
    {
        _paths = paths;
        _store = new Store(paths.DataFile);
    }

    public void Run(CancellationToken ct)
    {
        Directory.CreateDirectory(_paths.DataDir);
        Token = LoadOrCreateToken();
        _engine = new Engine(_store.Load(), new SystemClock()) { GapThreshold = TimeSpan.FromMinutes(2) };
        if (!_engine.Data.Garden.Initialized)
        {
            Flowers.EnsureInitialized(_engine.Data, _engine.Rng);
            Save();
        }

        var api = new ApiServer(this);
        api.Start();
        Log($"Vakten startet (v{Version}) på port {_paths.Port}{(_paths.Dev ? " [utviklermodus]" : "")}");

        while (!ct.IsCancellationRequested)
        {
            try { Step(); }
            catch (Exception e) { Log("Feil i vakten: " + e); }
            WaitHandle.WaitAny(new[] { _wake, ct.WaitHandle }, TimeSpan.FromSeconds(2));
        }

        api.Stop();
        lock (_gate) Save();
        Log("Vakten stoppet");
    }

    /// <summary>Én runde: oppdater økter, lukk apper, oppdater hosts-filen.</summary>
    public void Step()
    {
        BlockState block;
        lock (_gate)
        {
            var r = _engine.Tick();
            _block = block = r.Block;
            if (r.Changed || DateTime.Now - _lastSave > TimeSpan.FromMinutes(1)) Save();
        }

        if (block.Active && block.Apps.Count > 0)
        {
            var killed = Platform.KillMatching(block.Apps, Log);
            if (killed.Count > 0)
            {
                lock (_gate)
                {
                    foreach (var app in killed) _engine.RegisterBlockAttempt(app);
                    Save();
                }
            }
        }

        ApplyHosts(block.Active ? block.Sites : Array.Empty<string>());
    }

    private void ApplyHosts(IReadOnlyList<string> sites)
    {
        try
        {
            var current = File.Exists(_paths.HostsFile) ? File.ReadAllText(_paths.HostsFile) : "";
            var desired = HostsFile.Apply(current, sites);
            if (desired == current) return;
            File.WriteAllText(_paths.HostsFile, desired, new UTF8Encoding(false));
            Platform.FlushDns();
            _lastHostsError = null;
            Log(sites.Count > 0 ? $"Nettsider blokkert: {string.Join(", ", sites)}" : "Nettsideblokk fjernet");
        }
        catch (Exception e)
        {
            if (_lastHostsError != e.Message) Log("Klarte ikke skrive hosts-filen: " + e.Message);
            _lastHostsError = e.Message;
        }
    }

    /// <summary>Kjører en endring fra appen under lås, lagrer og vekker vakten så den virker med en gang.</summary>
    public T Mutate<T>(Func<Engine, T> change)
    {
        T result;
        lock (_gate)
        {
            result = change(_engine);
            Save();
        }
        _wake.Set();
        return result;
    }

    /// <summary>Nettleserutvidelsen meldte at en blokkert nettside ble forsøkt åpnet.</summary>
    public void RegisterSiteAttempt(string site)
    {
        lock (_gate)
        {
            if (_engine.Data.ActiveSession == null) return;
            if (!_engine.ComputeBlock(DateTime.Now).Sites.Contains(site, StringComparer.OrdinalIgnoreCase)) return;
            // samme side flere ganger på rad (f.eks. oppdatering) teller bare én gang
            if (_siteAttempts.TryGetValue(site, out var last) && DateTime.Now - last < TimeSpan.FromSeconds(20)) return;
            _siteAttempts[site] = DateTime.Now;
            _engine.RegisterBlockAttempt(site);
            Save();
        }
    }

    public T Read<T>(Func<Engine, T> read)
    {
        lock (_gate) return read(_engine);
    }

    /// <summary>Fjerner Fokus sin blokk fra hosts-filen (brukes ved avinstallering).</summary>
    public static void CleanHosts(string hostsPath)
    {
        if (!File.Exists(hostsPath)) return;
        var current = File.ReadAllText(hostsPath);
        var cleaned = HostsFile.Apply(current, Array.Empty<string>());
        if (cleaned != current) File.WriteAllText(hostsPath, cleaned, new UTF8Encoding(false));
        Platform.FlushDns();
    }

    private void Save()
    {
        _store.Save(_engine.Data);
        _lastSave = DateTime.Now;
    }

    private string LoadOrCreateToken()
    {
        try
        {
            if (File.Exists(_paths.TokenFile))
            {
                var t = File.ReadAllText(_paths.TokenFile).Trim();
                if (t.Length >= 32) return t;
            }
        }
        catch { }
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();
        File.WriteAllText(_paths.TokenFile, token);
        return token;
    }

    public void Log(string text)
    {
        var line = $"{DateTime.Now:yyyy-MM-dd HH:mm:ss}  {text}";
        if (_paths.Dev) Console.WriteLine(line);
        try
        {
            var f = new FileInfo(_paths.LogFile);
            if (f.Exists && f.Length > 1_000_000) f.Delete();
            File.AppendAllText(_paths.LogFile, line + Environment.NewLine);
        }
        catch { }
    }
}
