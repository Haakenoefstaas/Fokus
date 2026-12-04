namespace Fokus.Core;

public static class Ids
{
    public static string New() => Guid.NewGuid().ToString("N")[..10];
}

/// <summary>En navngitt samling apper og nettsider som kan blokkeres sammen.</summary>
public class BlockList
{
    public string Id { get; set; } = Ids.New();
    public string Name { get; set; } = "Ny liste";
    public string Icon { get; set; } = "🎯";
    public List<string> Apps { get; set; } = new();
    public List<string> Sites { get; set; } = new();
}

/// <summary>En gjentakende, planlagt økt, f.eks. hverdager 08:15–16:00.</summary>
public class Schedule
{
    public string Id { get; set; } = Ids.New();
    public string Name { get; set; } = "Planlagt økt";
    public bool Enabled { get; set; } = true;
    public List<DayOfWeek> Days { get; set; } = new();
    public string Start { get; set; } = "08:00";
    public string End { get; set; } = "16:00";
    public List<string> ListIds { get; set; } = new();
    public bool Strict { get; set; }
}

public enum SessionKind { Manual, Scheduled }

/// <summary>Økten som pågår akkurat nå.</summary>
public class ActiveSession
{
    public string Id { get; set; } = Ids.New();
    public SessionKind Kind { get; set; }
    public string? ScheduleId { get; set; }
    public string Name { get; set; } = "";
    public DateTime Start { get; set; }
    public DateTime PlannedEnd { get; set; }
    public bool Strict { get; set; }
    public List<string> ListIds { get; set; } = new();

    /// <summary>Kopi av appene/nettsidene da økta startet, så de ikke kan fjernes underveis.</summary>
    public List<string> Apps { get; set; } = new();
    public List<string> Sites { get; set; } = new();

    public int BlockAttempts { get; set; }
    public Dictionary<string, int> AttemptsByApp { get; set; } = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>Sist vakten så økta. Brukes til å trekke fra tid PC-en var av eller i dvale.</summary>
    public DateTime LastSeen { get; set; }
    public double PausedSeconds { get; set; }
}

/// <summary>En ferdig (eller avbrutt) økt i historikken.</summary>
public class SessionRecord
{
    public string Id { get; set; } = Ids.New();
    public SessionKind Kind { get; set; }
    public string Name { get; set; } = "";
    public DateTime Start { get; set; }
    public DateTime End { get; set; }
    public int PlannedMinutes { get; set; }
    public int FocusMinutes { get; set; }
    public bool Completed { get; set; }
    public bool Strict { get; set; }
    public int Xp { get; set; }
    public int Coins { get; set; }
    public int BlockAttempts { get; set; }
    public int FlowersPlanted { get; set; }
}

public class Settings
{
    public int DailyGoalMinutes { get; set; } = 60;
    public int DefaultMinutes { get; set; } = 50;
    public bool StrictByDefault { get; set; }
}

public class Progress
{
    /// <summary>Prestasjons-id → tidspunkt den ble låst opp.</summary>
    public Dictionary<string, DateTime> Achievements { get; set; } = new();
    /// <summary>Mynter brukt (reservert til basebyggingen som kommer senere).</summary>
    public int CoinsSpent { get; set; }
}

public class EventEntry
{
    public DateTime At { get; set; }
    public string Type { get; set; } = "";
    public string Text { get; set; } = "";
}

/// <summary>Alt Fokus lagrer. Lagres som én JSON-fil.</summary>
public class FokusData
{
    public int Version { get; set; } = 1;
    public Settings Settings { get; set; } = new();
    public List<BlockList> Lists { get; set; } = new();
    public List<Schedule> Schedules { get; set; } = new();
    public ActiveSession? ActiveSession { get; set; }
    public List<SessionRecord> History { get; set; } = new();
    public Progress Progress { get; set; } = new();
    public Garden Garden { get; set; } = new();

    /// <summary>Planlagte vinduer som er hoppet over, som "scheduleId|slutt-tid".</summary>
    public List<string> SkippedWindows { get; set; } = new();
    public List<EventEntry> Events { get; set; } = new();

    public static FokusData CreateDefault()
    {
        var d = new FokusData();
        d.Lists.Add(new BlockList
        {
            Name = "Sosiale medier og video",
            Icon = "📵",
            Sites = new() { "youtube.com", "instagram.com", "tiktok.com", "facebook.com", "reddit.com", "x.com", "snapchat.com" },
        });
        d.Lists.Add(new BlockList
        {
            Name = "Spill og chat",
            Icon = "🎮",
            Apps = new() { "steam", "EpicGamesLauncher", "Discord", "Battle.net" },
            Sites = new() { "twitch.tv", "store.steampowered.com" },
        });
        return d;
    }
}
