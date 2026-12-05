using System.Globalization;

namespace Fokus.Core;

public interface IClock { DateTime Now { get; } }
public sealed class SystemClock : IClock { public DateTime Now => DateTime.Now; }

/// <summary>Hva som skal blokkeres akkurat nå.</summary>
public record BlockState(bool Active, DateTime? Until, bool Strict, IReadOnlyList<string> Apps, IReadOnlyList<string> Sites)
{
    public static readonly BlockState None = new(false, null, false, Array.Empty<string>(), Array.Empty<string>());
}

/// <summary>Et konkret tidsvindu fra en tidsplan, f.eks. fredag 08:15–16:00.</summary>
public record ScheduleWindow(Schedule Schedule, DateTime Start, DateTime End)
{
    public string Key => $"{Schedule.Id}|{End:yyyy-MM-ddTHH:mm}";
}

public class TickResult
{
    public BlockState Block { get; set; } = BlockState.None;
    public SessionRecord? Finished { get; set; }
    public ActiveSession? Started { get; set; }
    public List<AchievementDef> NewAchievements { get; } = new();
    public bool Changed => Finished != null || Started != null || PrunedSkips;
    public bool PrunedSkips { get; set; }
}

public class FokusException(string message) : Exception(message);

/// <summary>
/// All logikk for økter, tidsplaner og streng modus. Ren logikk uten filer eller prosesser,
/// slik at den kan testes. Ikke trådsikker: kalleren må låse.
/// </summary>
public class Engine(FokusData data, IClock clock)
{
    public FokusData Data { get; } = data;
    public IClock Clock { get; } = clock;
    public Random Rng { get; set; } = new();

    public const int MaxMinutes = 12 * 60;

    // ------------------------------------------------------------------ Tidsplaner

    public static TimeSpan ParseTime(string s)
    {
        if (TimeSpan.TryParseExact(s.Trim(), new[] { @"h\:mm", @"hh\:mm" }, CultureInfo.InvariantCulture, out var t)
            && t >= TimeSpan.Zero && t < TimeSpan.FromDays(1))
            return t;
        throw new FokusException($"Ugyldig klokkeslett: '{s}' (bruk TT:MM)");
    }

    /// <summary>Vinduet til en tidsplan som inneholder tidspunktet, eller null.</summary>
    public static ScheduleWindow? WindowAt(Schedule s, DateTime now)
    {
        if (!s.Enabled || s.Days.Count == 0) return null;
        var from = ParseTime(s.Start);
        var to = ParseTime(s.End);
        if (from == to) return null;

        if (from < to)
        {
            if (s.Days.Contains(now.DayOfWeek) && now.TimeOfDay >= from && now.TimeOfDay < to)
                return new ScheduleWindow(s, now.Date + from, now.Date + to);
        }
        else // over midnatt, f.eks. 23:00–06:00
        {
            if (s.Days.Contains(now.DayOfWeek) && now.TimeOfDay >= from)
                return new ScheduleWindow(s, now.Date + from, now.Date.AddDays(1) + to);
            var yesterday = now.Date.AddDays(-1);
            if (s.Days.Contains(yesterday.DayOfWeek) && now.TimeOfDay < to)
                return new ScheduleWindow(s, yesterday + from, now.Date + to);
        }
        return null;
    }

    /// <summary>Neste gang tidsplanen starter etter tidspunktet (innen en uke).</summary>
    public static ScheduleWindow? NextWindow(Schedule s, DateTime after)
    {
        if (!s.Enabled || s.Days.Count == 0) return null;
        var from = ParseTime(s.Start);
        var to = ParseTime(s.End);
        if (from == to) return null;
        for (int i = 0; i <= 7; i++)
        {
            var day = after.Date.AddDays(i);
            if (!s.Days.Contains(day.DayOfWeek)) continue;
            var start = day + from;
            if (start <= after) continue;
            var end = from < to ? day + to : day.AddDays(1) + to;
            return new ScheduleWindow(s, start, end);
        }
        return null;
    }

    public List<ScheduleWindow> ActiveWindows(DateTime now) =>
        Data.Schedules
            .Select(s => WindowAt(s, now))
            .Where(w => w != null && !Data.SkippedWindows.Contains(w.Key))
            .Select(w => w!)
            .ToList();

    // ------------------------------------------------------------------ Hovedløkka

    /// <summary>
    /// Hvis satt: hull lengre enn dette mellom to Tick-kall (PC av eller i dvale) teller ikke som fokustid.
    /// </summary>
    public TimeSpan? GapThreshold { get; set; }

    public TickResult Tick()
    {
        var now = Clock.Now;
        var result = new TickResult();

        // 0. Trekk fra tid da vakten ikke kjørte
        if (GapThreshold is { } gapLimit && Data.ActiveSession is { } running)
        {
            var effectiveNow = now < running.PlannedEnd ? now : running.PlannedEnd;
            if (running.LastSeen != default && effectiveNow - running.LastSeen > gapLimit)
            {
                running.PausedSeconds += (effectiveNow - running.LastSeen).TotalSeconds;
                Log("pause", $"PC-en var borte i {(int)(effectiveNow - running.LastSeen).TotalMinutes} min – den tiden teller ikke");
            }
            if (effectiveNow > running.LastSeen) running.LastSeen = effectiveNow;
        }

        // 1. Ferdig med en økt?
        if (Data.ActiveSession is { } s && now >= s.PlannedEnd)
        {
            result.Finished = Finish(s, completed: true, end: s.PlannedEnd, result.NewAchievements);
        }

        // 2. Rydd bort gamle "hopp over"-markeringer
        int before = Data.SkippedWindows.Count;
        Data.SkippedWindows.RemoveAll(k =>
        {
            var parts = k.Split('|');
            return parts.Length != 2
                || !DateTime.TryParseExact(parts[1], "yyyy-MM-ddTHH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var end)
                || end <= now;
        });
        result.PrunedSkips = Data.SkippedWindows.Count != before;

        // 3. Start planlagt økt hvis et vindu er aktivt og ingen økt pågår
        var windows = ActiveWindows(now);
        if (Data.ActiveSession == null && windows.Count > 0)
        {
            var main = windows.OrderByDescending(w => w.End).First();
            var listIds = windows.SelectMany(w => w.Schedule.ListIds).Distinct().ToList();
            var session = new ActiveSession
            {
                Kind = SessionKind.Scheduled,
                ScheduleId = main.Schedule.Id,
                Name = main.Schedule.Name,
                Start = now,
                LastSeen = now,
                PlannedEnd = main.End,
                Strict = windows.Any(w => w.Schedule.Strict),
                ListIds = listIds,
            };
            Snapshot(session);
            Data.ActiveSession = session;
            result.Started = session;
            Log("start", $"Planlagt økt «{session.Name}» startet (til {session.PlannedEnd:HH:mm})");
        }

        result.Block = ComputeBlock(now, windows);
        return result;
    }

    public BlockState ComputeBlock(DateTime now, List<ScheduleWindow>? windows = null)
    {
        windows ??= ActiveWindows(now);
        var apps = new List<string>();
        var sites = new List<string>();
        DateTime? until = null;
        bool strict = false;

        if (Data.ActiveSession is { } s && s.PlannedEnd > now)
        {
            apps.AddRange(s.Apps);
            sites.AddRange(s.Sites);
            AddLists(s.ListIds, apps, sites);
            until = s.PlannedEnd;
            strict |= s.Strict;
        }
        foreach (var w in windows)
        {
            AddLists(w.Schedule.ListIds, apps, sites);
            if (until == null || w.End > until) until = w.End;
            strict |= w.Schedule.Strict;
        }

        if (until == null) return BlockState.None;
        return new BlockState(true, until, strict, Distinct(apps), Distinct(sites));
    }

    // ------------------------------------------------------------------ Økter

    public ActiveSession StartSession(int minutes, IEnumerable<string> listIds, bool strict, string? name)
    {
        if (Data.ActiveSession != null) throw new FokusException("En økt pågår allerede.");
        if (minutes < 1 || minutes > MaxMinutes) throw new FokusException($"Varighet må være mellom 1 og {MaxMinutes} minutter.");
        var ids = listIds.Distinct().ToList();
        if (ids.Count == 0) throw new FokusException("Velg minst én blokkliste.");
        foreach (var id in ids)
            if (Data.Lists.All(l => l.Id != id)) throw new FokusException("Ukjent blokkliste.");

        var now = Clock.Now;
        var s = new ActiveSession
        {
            Kind = SessionKind.Manual,
            Name = string.IsNullOrWhiteSpace(name) ? "Fokusøkt" : name.Trim(),
            Start = now,
            LastSeen = now,
            PlannedEnd = now.AddMinutes(minutes),
            Strict = strict,
            ListIds = ids,
        };
        Snapshot(s);
        Data.ActiveSession = s;
        Log("start", $"Fokusøkt «{s.Name}» startet ({minutes} min{(strict ? ", streng" : "")})");
        return s;
    }

    public void ExtendSession(int minutes)
    {
        var s = Data.ActiveSession ?? throw new FokusException("Ingen økt pågår.");
        if (minutes < 1 || minutes > 240) throw new FokusException("Du kan forlenge med 1–240 minutter om gangen.");
        if ((s.PlannedEnd.AddMinutes(minutes) - s.Start).TotalMinutes > MaxMinutes) throw new FokusException("Økta blir for lang.");
        s.PlannedEnd = s.PlannedEnd.AddMinutes(minutes);
        Log("extend", $"Økta forlenget med {minutes} min (til {s.PlannedEnd:HH:mm})");
    }

    /// <summary>Avbryter økta. Gir ingen XP. Ikke mulig i streng modus.</summary>
    public SessionRecord StopSession(List<AchievementDef>? newAchievements = null)
    {
        var s = Data.ActiveSession ?? throw new FokusException("Ingen økt pågår.");
        var now = Clock.Now;
        if (s.Strict && now < s.PlannedEnd)
            throw new FokusException($"Streng økt: kan ikke avbrytes før {s.PlannedEnd:HH:mm}. Du klarer det! 💪");

        // Planlagte vinduer som er aktive nå hoppes over, ellers starter de bare på nytt
        foreach (var w in ActiveWindows(now))
        {
            if (w.Schedule.Strict) throw new FokusException($"«{w.Schedule.Name}» er en streng tidsplan og kan ikke avbrytes før {w.End:HH:mm}.");
            Data.SkippedWindows.Add(w.Key);
        }
        return Finish(s, completed: false, end: now, newAchievements ?? new());
    }

    public void RegisterBlockAttempt(string app)
    {
        if (Data.ActiveSession is not { } s) return;
        s.BlockAttempts++;
        s.AttemptsByApp[app] = s.AttemptsByApp.GetValueOrDefault(app) + 1;
        Log("blocked", $"{app} ble blokkert");
    }

    private SessionRecord Finish(ActiveSession s, bool completed, DateTime end, List<AchievementDef> newAchievements)
    {
        var minutes = Math.Max(0, (int)Math.Floor((end - s.Start).TotalMinutes - s.PausedSeconds / 60.0 + 0.001));
        var planned = (int)Math.Round((s.PlannedEnd - s.Start).TotalMinutes);
        var rec = new SessionRecord
        {
            Id = s.Id,
            Kind = s.Kind,
            Name = s.Name,
            Start = s.Start,
            End = end,
            PlannedMinutes = planned,
            FocusMinutes = minutes,
            Completed = completed && minutes >= 1,
            Strict = s.Strict,
            BlockAttempts = s.BlockAttempts,
        };
        if (rec.Completed)
        {
            rec.Xp = Game.XpFor(minutes, s.Strict, s.BlockAttempts);
            rec.Coins = Game.CoinsFor(minutes);
        }
        Data.ActiveSession = null;

        if (minutes >= 1)
        {
            rec.FlowersPlanted = Flowers.PlantForSession(Data, rec, Rng).Count(f => !f.Wilted);
            Data.History.Add(rec);
        }
        if (rec.Completed)
        {
            Log("done", $"«{rec.Name}» fullført: {minutes} min, +{rec.Xp} XP, +{rec.Coins} mynter, {rec.FlowersPlanted} {(rec.FlowersPlanted == 1 ? "ny blomst" : "nye blomster")}");
            newAchievements.AddRange(Game.UnlockNew(Data, end));
            foreach (var a in newAchievements) Log("achievement", $"Prestasjon låst opp: {a.Icon} {a.Name}");
        }
        else
        {
            Log("abort", minutes >= 1 ? $"«{rec.Name}» avbrutt etter {minutes} min" : $"«{rec.Name}» avbrutt");
        }
        return rec;
    }

    // ------------------------------------------------------------------ Lister og tidsplaner

    public BlockList UpsertList(BlockList input)
    {
        var name = (input.Name ?? "").Trim();
        if (name.Length == 0) throw new FokusException("Lista må ha et navn.");
        var list = Data.Lists.FirstOrDefault(l => l.Id == input.Id);
        if (list == null)
        {
            list = new BlockList();
            if (!string.IsNullOrWhiteSpace(input.Id)) list.Id = input.Id;
            Data.Lists.Add(list);
        }
        list.Name = name.Length > 60 ? name[..60] : name;
        list.Icon = string.IsNullOrWhiteSpace(input.Icon) ? "🎯" : input.Icon.Trim();
        list.Apps = Distinct(input.Apps.Select(NormalizeApp).Where(a => a.Length > 0)).ToList();
        list.Sites = Distinct(input.Sites.Select(HostsFile.NormalizeDomain).Where(s => s.Length > 0)).ToList();
        return list;
    }

    public void DeleteList(string id)
    {
        if (Data.Lists.RemoveAll(l => l.Id == id) == 0) throw new FokusException("Fant ikke lista.");
        foreach (var s in Data.Schedules) s.ListIds.Remove(id);
        // En pågående økt beholder sin kopi av appene og nettsidene.
    }

    public Schedule UpsertSchedule(Schedule input)
    {
        var now = Clock.Now;
        var existing = Data.Schedules.FirstOrDefault(s => s.Id == input.Id);
        if (existing != null && existing.Strict && WindowAt(existing, now) != null)
            throw new FokusException($"«{existing.Name}» er streng og pågår nå. Du kan endre den etterpå.");

        var name = (input.Name ?? "").Trim();
        if (name.Length == 0) throw new FokusException("Tidsplanen må ha et navn.");
        ParseTime(input.Start);
        ParseTime(input.End);
        if (ParseTime(input.Start) == ParseTime(input.End)) throw new FokusException("Start og slutt kan ikke være like.");
        if (input.Days.Count == 0) throw new FokusException("Velg minst én dag.");
        var listIds = input.ListIds.Distinct().Where(id => Data.Lists.Any(l => l.Id == id)).ToList();
        if (listIds.Count == 0) throw new FokusException("Velg minst én blokkliste.");

        var s = existing;
        if (s == null)
        {
            s = new Schedule();
            if (!string.IsNullOrWhiteSpace(input.Id)) s.Id = input.Id;
            Data.Schedules.Add(s);
        }
        s.Name = name.Length > 60 ? name[..60] : name;
        s.Enabled = input.Enabled;
        s.Days = input.Days.Distinct().OrderBy(d => ((int)d + 6) % 7).ToList();
        s.Start = ParseTime(input.Start).ToString(@"hh\:mm");
        s.End = ParseTime(input.End).ToString(@"hh\:mm");
        s.ListIds = listIds;
        s.Strict = input.Strict;
        return s;
    }

    public void DeleteSchedule(string id)
    {
        var s = Data.Schedules.FirstOrDefault(x => x.Id == id) ?? throw new FokusException("Fant ikke tidsplanen.");
        if (s.Strict && WindowAt(s, Clock.Now) != null)
            throw new FokusException($"«{s.Name}» er streng og pågår nå. Du kan slette den etterpå.");
        Data.Schedules.Remove(s);
    }

    /// <summary>Hopper over dagens (eller pågående) vindu for en tidsplan.</summary>
    public void SkipNext(string id)
    {
        var s = Data.Schedules.FirstOrDefault(x => x.Id == id) ?? throw new FokusException("Fant ikke tidsplanen.");
        var now = Clock.Now;
        var w = WindowAt(s, now);
        if (w != null)
        {
            if (s.Strict) throw new FokusException($"«{s.Name}» er streng og pågår nå.");
            if (!Data.SkippedWindows.Contains(w.Key)) Data.SkippedWindows.Add(w.Key);
            Log("skip", $"Hopper over resten av «{s.Name}» i dag");
            // Var dette det eneste vinduet bak en planlagt økt, avsluttes økta (uten XP)
            if (Data.ActiveSession is { Kind: SessionKind.Scheduled, Strict: false } a && ActiveWindows(now).Count == 0)
                Finish(a, completed: false, end: now, new List<AchievementDef>());
            return;
        }
        w = NextWindow(s, now) ?? throw new FokusException("Tidsplanen har ingen kommende økter.");
        if (!Data.SkippedWindows.Contains(w.Key)) Data.SkippedWindows.Add(w.Key);
        Log("skip", $"Hopper over «{s.Name}» {w.Start:dd.MM HH:mm}");
    }

    public void UnskipNext(string id)
    {
        Data.SkippedWindows.RemoveAll(k => k.StartsWith(id + "|", StringComparison.Ordinal));
    }

    public PlantedFlower DiscoverFlower(string id, List<AchievementDef>? newAchievements = null)
    {
        var f = Flowers.Discover(Data, id, Clock.Now, Rng);
        var s = Flowers.Find(id)!;
        Log("discover", $"Ny art oppdaget: {s.Name} 🌸");
        var fresh = Game.UnlockNew(Data, Clock.Now);
        newAchievements?.AddRange(fresh);
        foreach (var a in fresh) Log("achievement", $"Prestasjon låst opp: {a.Icon} {a.Name}");
        return f;
    }

    public void UpdateSettings(Settings input)
    {
        Data.Settings.DailyGoalMinutes = Math.Clamp(input.DailyGoalMinutes, 5, 16 * 60);
        Data.Settings.DefaultMinutes = Math.Clamp(input.DefaultMinutes, 1, MaxMinutes);
        Data.Settings.StrictByDefault = input.StrictByDefault;
    }

    // ------------------------------------------------------------------ Hjelpere

    private void Snapshot(ActiveSession s)
    {
        var apps = new List<string>();
        var sites = new List<string>();
        AddLists(s.ListIds, apps, sites);
        s.Apps = Distinct(apps).ToList();
        s.Sites = Distinct(sites).ToList();
    }

    private void AddLists(IEnumerable<string> ids, List<string> apps, List<string> sites)
    {
        foreach (var id in ids)
        {
            var l = Data.Lists.FirstOrDefault(x => x.Id == id);
            if (l == null) continue;
            apps.AddRange(l.Apps);
            sites.AddRange(l.Sites);
        }
    }

    public void Log(string type, string text)
    {
        Data.Events.Add(new EventEntry { At = Clock.Now, Type = type, Text = text });
        if (Data.Events.Count > 60) Data.Events.RemoveRange(0, Data.Events.Count - 60);
    }

    public static string NormalizeApp(string app)
    {
        var a = (app ?? "").Trim().Trim('"');
        a = Path.GetFileName(a.Replace('\\', '/'));
        if (a.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) a = a[..^4];
        return a;
    }

    private static IReadOnlyList<string> Distinct(IEnumerable<string> items) =>
        items.Where(x => !string.IsNullOrWhiteSpace(x)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
}
