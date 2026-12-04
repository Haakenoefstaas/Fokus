using Fokus.Core;

// Enkel testkjører uten eksterne pakker: dotnet run --project tests/Fokus.Tests
int passed = 0, failed = 0;

void Test(string name, Action body)
{
    try { body(); passed++; Console.WriteLine($"  ✓ {name}"); }
    catch (Exception e) { failed++; Console.WriteLine($"  ✗ {name}\n      {e.Message}"); }
}
void Eq<T>(T expected, T actual, string what = "")
{
    if (!EqualityComparer<T>.Default.Equals(expected, actual))
        throw new Exception($"{what} forventet <{expected}>, fikk <{actual}>");
}
void True(bool cond, string what) { if (!cond) throw new Exception(what); }
void Throws(Action a, string what)
{
    try { a(); } catch (FokusException) { return; }
    throw new Exception($"forventet feil: {what}");
}

var fri = new DateTime(2026, 12, 4, 12, 0, 0);   // fredag
(Engine, FakeClock) NewEngine(DateTime start)
{
    var clock = new FakeClock(start);
    return (new Engine(FokusData.CreateDefault(), clock), clock);
}

Console.WriteLine("Hosts-fil");
Test("normaliserer domener", () =>
{
    Eq("youtube.com", HostsFile.NormalizeDomain("https://www.YouTube.com/watch?v=1"));
    Eq("old.reddit.com", HostsFile.NormalizeDomain("old.reddit.com/r/norway"));
    Eq("", HostsFile.NormalizeDomain("localhost"));
    Eq("", HostsFile.NormalizeDomain("127.0.0.1"));
    Eq("", HostsFile.NormalizeDomain("ikke et domene"));
});
Test("legger til og fjerner blokk uten å røre resten", () =>
{
    var original = "# Windows hosts\r\n127.0.0.1 minside.local\r\n";
    var blocked = HostsFile.Apply(original, new[] { "youtube.com" });
    True(blocked.Contains("0.0.0.0 youtube.com") && blocked.Contains("0.0.0.0 www.youtube.com") && blocked.Contains("0.0.0.0 m.youtube.com"), "mangler linjer");
    True(blocked.StartsWith(original.TrimEnd('\r', '\n')), "originalen er endret");
    Eq(blocked, HostsFile.Apply(blocked, new[] { "youtube.com" }), "idempotent");
    Eq(original, HostsFile.Apply(blocked, Array.Empty<string>()), "fjerning");
});

Console.WriteLine("Økter");
Test("manuell økt gir XP og mynter når den fullføres", () =>
{
    var (e, c) = NewEngine(fri);
    var list = e.Data.Lists[0];
    e.StartSession(50, new[] { list.Id }, strict: false, "Matte 2A");
    var b = e.Tick().Block;
    True(b.Active && b.Sites.Contains("youtube.com"), "skal blokkere");
    c.Now = fri.AddMinutes(50);
    var r = e.Tick();
    True(r.Finished != null && r.Finished.Completed, "skal være fullført");
    Eq(55, r.Finished!.Xp, "XP (50 * 1.1 uten forsøk)");
    Eq(10, r.Finished.Coins, "mynter");
    True(!r.Block.Active, "skal slutte å blokkere");
    True(r.NewAchievements.Any(a => a.Id == "forste-okt"), "første prestasjon");
});
Test("avbrutt økt gir ikke XP", () =>
{
    var (e, c) = NewEngine(fri);
    e.StartSession(50, new[] { e.Data.Lists[0].Id }, false, null);
    c.Now = fri.AddMinutes(20);
    var rec = e.StopSession();
    True(!rec.Completed && rec.Xp == 0 && rec.FocusMinutes == 20, "avbrutt");
    True(e.Data.ActiveSession == null, "ingen aktiv økt");
});
Test("streng økt kan ikke stoppes", () =>
{
    var (e, c) = NewEngine(fri);
    e.StartSession(30, new[] { e.Data.Lists[0].Id }, true, null);
    c.Now = fri.AddMinutes(10);
    Throws(() => e.StopSession(), "streng stopp");
    c.Now = fri.AddMinutes(30);
    var r = e.Tick();
    Eq(40, r.Finished!.Xp, "XP (30 * 1.2 * 1.1 = 39.6)");
});
Test("blokkerte forsøk fjerner bonusen", () =>
{
    var (e, c) = NewEngine(fri);
    e.StartSession(30, new[] { e.Data.Lists[1].Id }, false, null);
    e.RegisterBlockAttempt("Discord");
    e.RegisterBlockAttempt("Discord");
    c.Now = fri.AddMinutes(30);
    var r = e.Tick().Finished!;
    Eq(2, r.BlockAttempts, "forsøk");
    Eq(30, r.Xp, "XP uten bonus");
});
Test("sletting av liste under økt fjerner ikke blokkeringen", () =>
{
    var (e, _) = NewEngine(fri);
    var list = e.Data.Lists[0];
    e.StartSession(30, new[] { list.Id }, true, null);
    e.DeleteList(list.Id);
    True(e.Tick().Block.Sites.Contains("youtube.com"), "øyeblikksbildet skal gjelde");
});
Test("kan forlenge økt", () =>
{
    var (e, c) = NewEngine(fri);
    e.StartSession(25, new[] { e.Data.Lists[0].Id }, false, null);
    e.ExtendSession(15);
    c.Now = fri.AddMinutes(30);
    True(e.Tick().Finished == null, "skal fortsatt pågå");
    c.Now = fri.AddMinutes(40);
    Eq(40, e.Tick().Finished!.FocusMinutes, "minutter");
});

Test("tid PC-en var av teller ikke", () =>
{
    var (e, c) = NewEngine(fri);
    e.GapThreshold = TimeSpan.FromMinutes(2);
    e.StartSession(60, new[] { e.Data.Lists[0].Id }, false, null);
    for (int m = 1; m <= 20; m++) { c.Now = fri.AddMinutes(m); e.Tick(); }   // 20 min våken
    c.Now = fri.AddMinutes(60);                                             // 40 min i dvale
    var r = e.Tick().Finished!;
    Eq(20, r.FocusMinutes, "fokusminutter");
    Eq(20, r.Xp, "XP (under 25 min: ingen bonus)");
});

Console.WriteLine("Tidsplaner");
Schedule Weekdays(Engine e, bool strict = false) => e.UpsertSchedule(new Schedule
{
    Name = "Skole", Days = new() { DayOfWeek.Monday, DayOfWeek.Tuesday, DayOfWeek.Wednesday, DayOfWeek.Thursday, DayOfWeek.Friday },
    Start = "08:15", End = "16:00", ListIds = new() { e.Data.Lists[0].Id }, Strict = strict,
});
Test("planlagt økt starter og slutter av seg selv", () =>
{
    var (e, c) = NewEngine(fri);
    Weekdays(e);
    var r = e.Tick();
    True(r.Started != null && r.Block.Active, "skal starte");
    Eq(new DateTime(2026, 12, 4, 16, 0, 0), r.Started!.PlannedEnd, "slutt");
    c.Now = new DateTime(2026, 12, 4, 16, 0, 0);
    r = e.Tick();
    True(r.Finished!.Completed && !r.Block.Active, "skal fullføres");
    Eq(240, r.Finished.FocusMinutes, "minutter");
});
Test("ikke aktiv i helgen", () =>
{
    var (e, _) = NewEngine(new DateTime(2026, 12, 5, 12, 0, 0));
    Weekdays(e);
    True(!e.Tick().Block.Active, "lørdag");
});
Test("vindu over midnatt", () =>
{
    var (e, _) = NewEngine(new DateTime(2026, 12, 5, 1, 30, 0)); // natt til lørdag
    e.UpsertSchedule(new Schedule { Name = "Natt", Days = new() { DayOfWeek.Friday }, Start = "23:00", End = "06:00", ListIds = new() { e.Data.Lists[0].Id } });
    var b = e.Tick().Block;
    True(b.Active, "skal være aktiv");
    Eq(new DateTime(2026, 12, 5, 6, 0, 0), b.Until, "slutt");
});
Test("hoppe over pågående planlagt økt", () =>
{
    var (e, c) = NewEngine(fri);
    var s = Weekdays(e);
    e.Tick();
    c.Now = fri.AddMinutes(5);
    e.SkipNext(s.Id);
    True(e.Data.ActiveSession == null, "økta skal være avsluttet");
    True(!e.Tick().Block.Active, "skal ikke starte igjen i dag");
    c.Now = new DateTime(2026, 12, 7, 9, 0, 0); // mandag
    True(e.Tick().Block.Active, "skal være tilbake mandag");
});
Test("streng tidsplan kan ikke stoppes, endres eller slettes mens den pågår", () =>
{
    var (e, _) = NewEngine(fri);
    var s = Weekdays(e, strict: true);
    e.Tick();
    Throws(() => e.StopSession(), "stopp");
    Throws(() => e.SkipNext(s.Id), "hopp over");
    Throws(() => e.DeleteSchedule(s.Id), "slett");
    Throws(() => e.UpsertSchedule(new Schedule { Id = s.Id, Name = "x", Enabled = false, Days = s.Days, Start = s.Start, End = s.End, ListIds = s.ListIds }), "deaktiver");
});
Test("ugyldige tidsplaner avvises", () =>
{
    var (e, _) = NewEngine(fri);
    Throws(() => e.UpsertSchedule(new Schedule { Name = "x", Days = new() { DayOfWeek.Monday }, Start = "25:00", End = "10:00", ListIds = new() { e.Data.Lists[0].Id } }), "klokkeslett");
    Throws(() => e.UpsertSchedule(new Schedule { Name = "x", Days = new(), Start = "08:00", End = "10:00", ListIds = new() { e.Data.Lists[0].Id } }), "ingen dager");
});
Test("neste vindu", () =>
{
    var s = new Schedule { Days = new() { DayOfWeek.Monday }, Start = "08:00", End = "10:00" };
    var w = Engine.NextWindow(s, fri)!;
    Eq(new DateTime(2026, 12, 7, 8, 0, 0), w.Start, "start");
});

Console.WriteLine("Spill");
Test("nivåer", () =>
{
    Eq(1, Game.LevelFor(0).Level, "0 XP");
    Eq(1, Game.LevelFor(99).Level, "99 XP");
    Eq(2, Game.LevelFor(100).Level, "100 XP");
    Eq(3, Game.LevelFor(225).Level, "225 XP");
    Eq("Lærling", Game.LevelFor(225).Title, "tittel");
});
Test("streaks", () =>
{
    var today = new DateOnly(2026, 12, 4);
    var daily = new Dictionary<DateOnly, int>
    {
        [today.AddDays(-1)] = 60, [today.AddDays(-2)] = 70, [today.AddDays(-3)] = 10,
        [today.AddDays(-10)] = 60, [today.AddDays(-11)] = 60, [today.AddDays(-12)] = 60, [today.AddDays(-13)] = 60,
    };
    var (cur, longest) = Game.Streaks(daily, 60, today);
    Eq(2, cur, "nåværende (i dag ikke nådd ennå)");
    Eq(4, longest, "lengste");
    daily[today] = 60;
    Eq(3, Game.Streaks(daily, 60, today).Current, "med i dag");
});
Test("lagring rundtur", () =>
{
    var path = Path.Combine(Path.GetTempPath(), "fokus-test-" + Guid.NewGuid() + ".json");
    var (e, _) = NewEngine(fri);
    e.StartSession(10, new[] { e.Data.Lists[0].Id }, true, "Lagre");
    var store = new Store(path);
    store.Save(e.Data);
    var loaded = store.Load();
    Eq("Lagre", loaded.ActiveSession!.Name, "navn");
    Eq(e.Data.ActiveSession!.PlannedEnd, loaded.ActiveSession.PlannedEnd, "slutt");
    Eq(e.Data.Lists.Count, loaded.Lists.Count, "lister");
    File.Delete(path);
});

Console.WriteLine("Blomsterengen");
Test("fullført økt planter blomster, avbrutt gir en visnet", () =>
{
    var (e, c) = NewEngine(fri);
    e.Rng = new Random(1);
    e.StartSession(50, new[] { e.Data.Lists[0].Id }, false, "Matte");
    c.Now = fri.AddMinutes(50);
    var r = e.Tick().Finished!;
    Eq(4, r.FlowersPlanted, "50 min uten forsøk = 3 + 1 bonus");
    Eq(4, e.Data.Garden.Flowers.Count, "på engen");
    True(e.Data.Garden.Flowers.All(f => Flowers.Starters.Contains(f.Species)), "bare oppdagede arter");
    e.StartSession(30, new[] { e.Data.Lists[0].Id }, false, null);
    c.Now = fri.AddMinutes(60);
    e.StopSession();
    Eq(1, e.Data.Garden.Flowers.Count(f => f.Wilted), "visnet");
});
Test("oppdage ny art koster mynter og krever nivå", () =>
{
    var (e, c) = NewEngine(fri);
    Throws(() => e.DiscoverFlower("blaklokke"), "uten mynter");
    e.Data.History.Add(new SessionRecord { Completed = true, FocusMinutes = 600, Coins = 120, Xp = 600, Start = fri.AddDays(-1), End = fri.AddDays(-1) });
    e.DiscoverFlower("blaklokke");
    True(e.Data.Garden.Discovered.Contains("blaklokke"), "oppdaget");
    Eq(95, Game.CoinBalance(e.Data), "mynter igjen");
    Throws(() => e.DiscoverFlower("blaklokke"), "to ganger");
    Throws(() => e.DiscoverFlower("nordlys"), "for lavt nivå");
    True(e.Data.Progress.Achievements.ContainsKey("forste-funn"), "prestasjon");
});
Test("gamle økter fyller engen første gang", () =>
{
    var d = FokusData.CreateDefault();
    d.Garden = new Garden();
    d.History.Add(new SessionRecord { Completed = true, FocusMinutes = 45, Start = fri, End = fri.AddMinutes(45), BlockAttempts = 2 });
    Flowers.EnsureInitialized(d, new Random(2));
    Eq(3, d.Garden.Flowers.Count, "45 min = 3 blomster");
    Flowers.EnsureInitialized(d, new Random(2));
    Eq(3, d.Garden.Flowers.Count, "bare én gang");
});
Test("blomstene spres utover engen", () =>
{
    var g = new Garden();
    var rng = new Random(3);
    for (int i = 0; i < 60; i++) Flowers.Plant(g, "prestekrage", fri, rng);
    True(g.Flowers.All(f => f.X >= 0 && f.X <= 1 && f.Y >= 0 && f.Y <= 1), "innenfor");
    True(g.Flowers.Count(f => f.X < 0.5) > 15 && g.Flowers.Count(f => f.X >= 0.5) > 15, "begge sider");
});
Test("eldre datafil uten eng kan lastes", () =>
{
    var path = Path.Combine(Path.GetTempPath(), "fokus-old-" + Guid.NewGuid() + ".json");
    File.WriteAllText(path, "{\"version\":1,\"history\":[],\"lists\":[]}");
    var d = new Store(path).Load();
    True(d.Garden != null && !d.Garden.Initialized, "skal migreres");
    File.Delete(path);
});

Console.WriteLine($"\n{passed} bestått, {failed} feilet");
return failed == 0 ? 0 : 1;

class FakeClock(DateTime now) : IClock { public DateTime Now { get; set; } = now; }
