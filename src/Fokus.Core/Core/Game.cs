namespace Fokus.Core;

public record LevelInfo(int Level, string Title, int XpTotal, int XpInLevel, int XpForLevel, string? NextTitle, int NextTitleLevel);

public record AchievementDef(string Id, string Icon, string Name, string Description, Func<GameStats, bool> Check);

/// <summary>Tall utledet fra historikken som prestasjonene sjekkes mot.</summary>
public class GameStats
{
    public List<SessionRecord> Completed { get; init; } = new();
    public Dictionary<DateOnly, int> DailyMinutes { get; init; } = new();
    public int TotalMinutes { get; init; }
    public int CurrentStreak { get; init; }
    public int LongestStreak { get; init; }
    public int FlowerCount { get; init; }
    public int DiscoveredCount { get; init; }
}

/// <summary>Spill-laget: XP, nivåer, mynter, streaks og prestasjoner.</summary>
public static class Game
{
    // ------------------------------------------------------------------ XP og mynter

    /// <summary>1 XP per minutt. +20 % for streng modus, +10 % for økter på 25+ min uten blokkerte forsøk.</summary>
    public static int XpFor(int minutes, bool strict, int blockAttempts)
    {
        double xp = minutes;
        if (strict) xp *= 1.2;
        if (blockAttempts == 0 && minutes >= 25) xp *= 1.1;
        return (int)Math.Round(xp);
    }

    /// <summary>1 mynt per 5 minutter. Mynter skal brukes i basebyggingen senere.</summary>
    public static int CoinsFor(int minutes) => minutes / 5;

    public static int TotalXp(FokusData d) => d.History.Where(r => r.Completed).Sum(r => r.Xp);
    public static int CoinBalance(FokusData d) => d.History.Where(r => r.Completed).Sum(r => r.Coins) - d.Progress.CoinsSpent;

    // ------------------------------------------------------------------ Nivåer

    private static readonly (int Level, string Title)[] Titles =
    {
        (1, "Nybegynner"), (3, "Lærling"), (5, "Fokusert"), (8, "Dypdykker"),
        (12, "Flytmester"), (16, "Zen-munk"), (20, "Stormester"), (30, "Legende"),
    };

    public static int XpToNext(int level) => 100 + 25 * (level - 1);

    public static LevelInfo LevelFor(int totalXp)
    {
        int level = 1, rest = Math.Max(0, totalXp);
        while (rest >= XpToNext(level)) { rest -= XpToNext(level); level++; }
        var title = Titles.Last(t => t.Level <= level).Title;
        var next = Titles.FirstOrDefault(t => t.Level > level);
        return new LevelInfo(level, title, totalXp, rest, XpToNext(level), next.Title, next.Level);
    }

    // ------------------------------------------------------------------ Streaks

    public static Dictionary<DateOnly, int> DailyMinutes(IEnumerable<SessionRecord> history)
    {
        var map = new Dictionary<DateOnly, int>();
        foreach (var r in history.Where(r => r.Completed))
        {
            var day = DateOnly.FromDateTime(r.Start);
            map[day] = map.GetValueOrDefault(day) + r.FocusMinutes;
        }
        return map;
    }

    /// <summary>
    /// Nåværende streak: antall dager på rad dagsmålet er nådd. Dagen i dag teller med hvis målet
    /// er nådd, ellers er streaken fortsatt i live fra i går (du har resten av dagen på deg).
    /// </summary>
    public static (int Current, int Longest) Streaks(Dictionary<DateOnly, int> daily, int goal, DateOnly today)
    {
        bool Met(DateOnly d) => daily.GetValueOrDefault(d) >= goal;

        int current = 0;
        var day = Met(today) ? today : today.AddDays(-1);
        while (Met(day)) { current++; day = day.AddDays(-1); }

        int longest = 0, run = 0;
        DateOnly? prev = null;
        foreach (var d in daily.Keys.Where(Met).OrderBy(d => d))
        {
            run = prev.HasValue && d == prev.Value.AddDays(1) ? run + 1 : 1;
            longest = Math.Max(longest, run);
            prev = d;
        }
        return (current, Math.Max(longest, current));
    }

    public static GameStats StatsFor(FokusData data, DateTime now)
    {
        var completed = data.History.Where(r => r.Completed).ToList();
        var daily = DailyMinutes(completed);
        var (cur, longest) = Streaks(daily, data.Settings.DailyGoalMinutes, DateOnly.FromDateTime(now));
        return new GameStats
        {
            Completed = completed,
            DailyMinutes = daily,
            TotalMinutes = completed.Sum(r => r.FocusMinutes),
            CurrentStreak = cur,
            LongestStreak = longest,
            FlowerCount = data.Garden?.Flowers.Count(f => !f.Wilted) ?? 0,
            DiscoveredCount = data.Garden?.Discovered.Count ?? 0,
        };
    }

    // ------------------------------------------------------------------ Prestasjoner

    public static readonly List<AchievementDef> Achievements = new()
    {
        new("forste-okt", "🌱", "Første steg", "Fullfør din første fokusøkt", s => s.Completed.Count >= 1),
        new("ti-okter", "🔟", "I gang", "Fullfør 10 økter", s => s.Completed.Count >= 10),
        new("femti-okter", "🧱", "Vanedyr", "Fullfør 50 økter", s => s.Completed.Count >= 50),
        new("hundre-okter", "💯", "Hundre!", "Fullfør 100 økter", s => s.Completed.Count >= 100),

        new("ti-timer", "⏳", "Ti timer", "10 timer fokus totalt", s => s.TotalMinutes >= 600),
        new("femti-timer", "📚", "Femti timer", "50 timer fokus totalt", s => s.TotalMinutes >= 3000),
        new("hundre-timer", "🏛️", "Hundre timer", "100 timer fokus totalt", s => s.TotalMinutes >= 6000),

        new("streak-3", "🔥", "Varm", "Nå dagsmålet 3 dager på rad", s => s.LongestStreak >= 3),
        new("streak-7", "🔥", "En hel uke", "Nå dagsmålet 7 dager på rad", s => s.LongestStreak >= 7),
        new("streak-30", "🌋", "Månedsmester", "Nå dagsmålet 30 dager på rad", s => s.LongestStreak >= 30),
        new("streak-100", "☄️", "Uknuselig", "Nå dagsmålet 100 dager på rad", s => s.LongestStreak >= 100),

        new("dypdykk", "🤿", "Dypdykk", "Fullfør en økt på minst 90 minutter", s => s.Completed.Any(r => r.FocusMinutes >= 90)),
        new("maraton", "🏃", "Maraton", "Fullfør en økt på minst 3 timer", s => s.Completed.Any(r => r.FocusMinutes >= 180)),
        new("pugghelt", "🧠", "Pugghelt", "4 timer fokus på én dag", s => s.DailyMinutes.Values.Any(m => m >= 240)),

        new("standhaftig", "🔒", "Standhaftig", "Fullfør en streng økt på minst 60 minutter",
            s => s.Completed.Any(r => r.Strict && r.FocusMinutes >= 60)),
        new("urokkelig", "🧘", "Urokkelig", "60+ minutter uten et eneste blokkert forsøk",
            s => s.Completed.Any(r => r.FocusMinutes >= 60 && r.BlockAttempts == 0)),

        new("morgenfugl", "🌅", "Morgenfugl", "Start en økt før kl. 07", s => s.Completed.Any(r => r.Start.Hour < 7 && r.Start.Hour >= 4)),
        new("nattugle", "🦉", "Nattugle", "Fullfør en økt som starter etter kl. 22", s => s.Completed.Any(r => r.Start.Hour >= 22)),
        new("helgekriger", "⚔️", "Helgekriger", "Fokuser både lørdag og søndag i samme helg",
            s => s.DailyMinutes.Keys.Any(d => d.DayOfWeek == DayOfWeek.Saturday && s.DailyMinutes.ContainsKey(d.AddDays(1)))),

        new("forste-funn", "🔍", "Oppdager", "Oppdag din første nye blomsterart", s => s.DiscoveredCount > Flowers.Starters.Length),
        new("botaniker", "🌿", "Botaniker", "Oppdag 10 blomsterarter", s => s.DiscoveredCount >= 10),
        new("herbarium", "📖", "Komplett herbarium", "Oppdag alle artene", s => s.DiscoveredCount >= Flowers.Catalog.Count),
        new("blomster-100", "🌼", "Blomstrende", "100 blomster på engen", s => s.FlowerCount >= 100),
        new("blomster-500", "🌺", "Et hav av blomster", "500 blomster på engen", s => s.FlowerCount >= 500),
    };

    /// <summary>Låser opp prestasjoner som nå er oppnådd, og returnerer de nye.</summary>
    public static List<AchievementDef> UnlockNew(FokusData data, DateTime now)
    {
        var stats = StatsFor(data, now);
        var fresh = new List<AchievementDef>();
        foreach (var a in Achievements)
        {
            if (data.Progress.Achievements.ContainsKey(a.Id)) continue;
            if (!a.Check(stats)) continue;
            data.Progress.Achievements[a.Id] = now;
            fresh.Add(a);
        }
        return fresh;
    }
}
