using Fokus.Core;

namespace Fokus.Vakt;

/// <summary>Setter sammen alt appen trenger å vise, i ett JSON-objekt.</summary>
public static class StateBuilder
{
    /// <summary>Liten oppsummering til varsler fra oppgavelinjen.</summary>
    public static object Status(Engine e)
    {
        var s = e.Data.ActiveSession;
        var last = e.Data.History.Count > 0 ? e.Data.History[^1] : null;
        return new
        {
            session = s == null ? null : new { s.Id, s.Name, s.Kind, s.PlannedEnd, s.Strict },
            last = last == null ? null : new { last.Id, last.Name, last.Completed, last.Xp, last.Coins, last.FlowersPlanted, last.FocusMinutes },
        };
    }

    /// <summary>Det nettleserutvidelsen trenger: hva som er blokkert, og litt motivasjon til blokkeringssiden.</summary>
    public static object Extension(Engine e)
    {
        var now = e.Clock.Now;
        var block = e.ComputeBlock(now);
        var s = e.Data.ActiveSession;
        var stats = Game.StatsFor(e.Data, now);
        int focused = s == null ? 0 : Math.Max(0, (int)((Min(now, s.PlannedEnd) - s.Start).TotalMinutes - s.PausedSeconds / 60));
        int planned = s == null ? 0 : (int)Math.Round((s.PlannedEnd - s.Start).TotalMinutes - s.PausedSeconds / 60);
        var flowers = e.Data.Garden.Flowers;
        return new
        {
            active = block.Active,
            block.Strict,
            sites = block.Sites,
            until = block.Until,
            start = s?.Start,
            name = s?.Name ?? (block.Active ? "Planlagt økt" : null),
            focusedMinutes = focused,
            flowersPending = s == null ? 0 : Flowers.CountFor(planned, s.BlockAttempts),
            streak = stats.CurrentStreak,
            flowerCount = stats.FlowerCount,
            flowers = flowers.Count > 400 ? flowers.Skip(flowers.Count - 400) : flowers,
        };
    }

    private static DateTime Min(DateTime a, DateTime b) => a < b ? a : b;

    public static object Build(Engine e, Guard guard)
    {
        var now = e.Clock.Now;
        var d = e.Data;
        var block = e.ComputeBlock(now);
        var stats = Game.StatsFor(d, now);
        var xpTotal = stats.Completed.Sum(r => r.Xp);
        var coinsEarned = stats.Completed.Sum(r => r.Coins);
        var today = DateOnly.FromDateTime(now);
        var weekStart = today.AddDays(-(((int)today.DayOfWeek + 6) % 7)); // mandag

        var s = d.ActiveSession;
        object? session = s == null ? null : new
        {
            s.Id, s.Kind, s.Name, s.Start, s.PlannedEnd, s.Strict, s.ListIds, s.BlockAttempts, s.AttemptsByApp,
            pausedMinutes = (int)(s.PausedSeconds / 60),
        };

        var schedules = d.Schedules.Select(x =>
        {
            ScheduleWindow? active = null, next = null;
            try { active = Engine.WindowAt(x, now); next = Engine.NextWindow(x, now); } catch { }
            var skippedNow = active != null && d.SkippedWindows.Contains(active.Key);
            var skippedNext = next != null && d.SkippedWindows.Contains(next.Key);
            return new
            {
                x.Id, x.Name, x.Enabled, x.Days, x.Start, x.End, x.ListIds, x.Strict,
                activeNow = active != null && !skippedNow,
                activeUntil = active?.End,
                skippedNow,
                next = next == null ? null : new { start = next.Start, end = next.End, skipped = skippedNext },
            };
        }).ToList();

        var daily = new List<object>();
        for (int i = 139; i >= 0; i--)
        {
            var day = today.AddDays(-i);
            daily.Add(new { date = day.ToString("yyyy-MM-dd"), minutes = stats.DailyMinutes.GetValueOrDefault(day) });
        }

        return new
        {
            now,
            version = Guard.Version,
            dev = guard.Paths.Dev,
            platform = OperatingSystem.IsMacOS() ? "mac" : OperatingSystem.IsWindows() ? "windows" : "other",
            extensionConnected = DateTime.Now - guard.ExtensionSeen < TimeSpan.FromMinutes(3),
            block = new { block.Active, block.Until, block.Strict, block.Apps, block.Sites },
            session,
            level = Game.LevelFor(xpTotal),
            progress = new
            {
                coins = coinsEarned - d.Progress.CoinsSpent,
                coinsEarned,
                streak = stats.CurrentStreak,
                longestStreak = stats.LongestStreak,
                todayMinutes = stats.DailyMinutes.GetValueOrDefault(today),
                weekMinutes = stats.DailyMinutes.Where(kv => kv.Key >= weekStart).Sum(kv => kv.Value),
                dailyGoal = d.Settings.DailyGoalMinutes,
                totalMinutes = stats.TotalMinutes,
                totalSessions = stats.Completed.Count,
                abortedSessions = d.History.Count(r => !r.Completed),
                streakSafeToday = stats.DailyMinutes.GetValueOrDefault(today) >= d.Settings.DailyGoalMinutes,
            },
            lists = d.Lists,
            schedules,
            settings = d.Settings,
            history = d.History.AsEnumerable().Reverse().Take(60),
            daily,
            achievements = Game.Achievements.Select(a => new
            {
                a.Id, a.Icon, a.Name, a.Description,
                unlockedAt = d.Progress.Achievements.TryGetValue(a.Id, out var at) ? at : (DateTime?)null,
            }),
            events = d.Events.AsEnumerable().Reverse().Take(25),
            garden = new
            {
                flowers = d.Garden.Flowers.Count > 1500 ? d.Garden.Flowers.Skip(d.Garden.Flowers.Count - 1500) : d.Garden.Flowers,
                total = d.Garden.Flowers.Count(f => !f.Wilted),
                species = Flowers.Catalog.Select(sp => new
                {
                    sp.Id, sp.Name, sp.Latin, sp.Rarity, sp.Price, sp.Level, sp.Note,
                    discovered = d.Garden.Discovered.Contains(sp.Id),
                    count = d.Garden.Flowers.Count(f => f.Species == sp.Id && !f.Wilted),
                }),
            },
        };
    }
}
