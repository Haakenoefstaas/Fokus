namespace Fokus.Vakt;

/// <summary>Hvor Fokus lagrer ting. På Windows: C:\ProgramData\Fokus (bare admin/SYSTEM kan endre filene).</summary>
public class Paths
{
    public const int DefaultPort = 47615;

    public required string DataDir { get; init; }
    public required string HostsFile { get; init; }
    public int Port { get; init; } = DefaultPort;
    public bool Dev { get; init; }

    public string DataFile => Path.Combine(DataDir, "data.json");
    public string TokenFile => Path.Combine(DataDir, "token.txt");
    public string LogFile => Path.Combine(DataDir, "fokus.log");

    public static Paths Windows() => new()
    {
        DataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "Fokus"),
        HostsFile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "drivers", "etc", "hosts"),
    };

    /// <summary>macOS: vakten kjører som root via launchd. Bare root kan endre filene her.</summary>
    public static Paths Mac() => new()
    {
        DataDir = "/Library/Application Support/Fokus",
        HostsFile = "/etc/hosts",
    };

    /// <summary>Riktige stier for operativsystemet vakten kjører på.</summary>
    public static Paths ForThisSystem() => OperatingSystem.IsMacOS() ? Mac() : Windows();

    /// <summary>Utviklermodus: alt i én mappe, med en falsk hosts-fil. Kan kjøres uten admin på alle OS.</summary>
    public static Paths Development(string dir, int port) => new()
    {
        DataDir = Path.GetFullPath(dir),
        HostsFile = Path.Combine(Path.GetFullPath(dir), "hosts"),
        Port = port,
        Dev = true,
    };
}
