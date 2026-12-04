namespace Fokus.Core;

public enum Rarity { Vanlig, Uvanlig, Sjelden, Episk, Legendarisk }

/// <summary>En blomsterart i herbariet. Utseendet ligger i wwwroot/meadow.js.</summary>
public record FlowerSpecies(string Id, string Name, string Latin, Rarity Rarity, int Price, int Level, string Note);

/// <summary>En blomst som står på engen.</summary>
public class PlantedFlower
{
    public string Id { get; set; } = Ids.New();
    public string Species { get; set; } = "";
    /// <summary>0 = venstre, 1 = høyre.</summary>
    public double X { get; set; }
    /// <summary>Dybde: 0 = langt borte ved horisonten, 1 = helt nærmest.</summary>
    public double Y { get; set; }
    public int Seed { get; set; }
    public DateTime PlantedAt { get; set; }
    public string? SessionId { get; set; }
    public bool Wilted { get; set; }
    public string? Note { get; set; }
}

public class Garden
{
    public bool Initialized { get; set; }
    public List<string> Discovered { get; set; } = new(Fokus.Core.Flowers.Starters);
    public List<PlantedFlower> Flowers { get; set; } = new();
}

/// <summary>Blomsterengen: hvilke arter som finnes, hva de koster, og hvordan økter blir til blomster.</summary>
public static class Flowers
{
    public static readonly string[] Starters = { "prestekrage", "smorblomst", "rodklover" };

    public static readonly List<FlowerSpecies> Catalog = new()
    {
        new("prestekrage", "Prestekrage", "Leucanthemum vulgare", Rarity.Vanlig, 0, 1, "Engens trofaste klassiker. Står der hver sommer, uansett vær."),
        new("smorblomst", "Smørblomst", "Ranunculus acris", Rarity.Vanlig, 0, 1, "Så blank at den kaster gult lys under haka di."),
        new("rodklover", "Rødkløver", "Trifolium pratense", Rarity.Vanlig, 0, 1, "Humlenes favoritt. Hvert hode er hundre små blomster."),
        new("blaklokke", "Blåklokke", "Campanula rotundifolia", Rarity.Vanlig, 25, 1, "Norges nasjonalblomst. Ringer stille i vinden."),
        new("hvitveis", "Hvitveis", "Anemone nemorosa", Rarity.Vanlig, 25, 1, "Vårens første tegn, før trærne har fått blader."),
        new("forglemmegei", "Forglemmegei", "Myosotis scorpioides", Rarity.Vanlig, 30, 1, "Små himmelblå blomster med et gult øye i midten."),
        new("kornblomst", "Kornblomst", "Centaurea cyanus", Rarity.Vanlig, 35, 2, "Den blåeste blåfargen du finner i naturen."),
        new("stemorsblomst", "Stemorsblomst", "Viola tricolor", Rarity.Vanlig, 40, 2, "Tre farger og et lite ansikt som ser rett på deg."),
        new("valmue", "Kornvalmue", "Papaver rhoeas", Rarity.Uvanlig, 60, 3, "Kronblader tynne som silkepapir. Blomstrer bare én dag."),
        new("engnellik", "Engnellik", "Dianthus deltoides", Rarity.Uvanlig, 70, 3, "Frynsete kronblad med en mørk ring, som malt med pensel."),
        new("lupin", "Hagelupin", "Lupinus polyphyllus", Rarity.Uvanlig, 80, 4, "Høye tårn av blomster i lilla, rosa og blått."),
        new("linnea", "Linnea", "Linnaea borealis", Rarity.Uvanlig, 90, 4, "To bittesmå klokker på samme stilk. Lukter vanilje om kvelden."),
        new("fingerbol", "Revebjelle", "Digitalis purpurea", Rarity.Sjelden, 150, 5, "Prikkete klokker som henger på rekke. Vakker, men giftig."),
        new("lavendel", "Lavendel", "Lavandula angustifolia", Rarity.Sjelden, 180, 6, "Duften roer tankene. Perfekt naboskap for lange økter."),
        new("nyperose", "Nyperose", "Rosa canina", Rarity.Sjelden, 220, 7, "Villrosa med fem hjerteformede kronblad."),
        new("sverdlilje", "Sverdlilje", "Iris pseudacorus", Rarity.Sjelden, 250, 8, "Gule flagg langs bekken, med blader som sverd."),
        new("solsikke", "Solsikke", "Helianthus annuus", Rarity.Episk, 400, 10, "Frøene sitter i en perfekt gyllen spiral. Ren matematikk."),
        new("marisko", "Marisko", "Cypripedium calceolus", Rarity.Episk, 600, 12, "Norges vakreste orkidé. Fredet og svært sjelden."),
        new("maneklokke", "Måneklokke", "Campanula lunaris", Rarity.Legendarisk, 1000, 15, "Ingen har sett den om dagen. Lyser svakt når månen står opp."),
        new("nordlys", "Nordlysblomst", "Flos borealis", Rarity.Legendarisk, 1500, 20, "Kronbladene skifter farge som nordlyset over vinterhimmelen."),
    };

    public static FlowerSpecies? Find(string id) => Catalog.FirstOrDefault(s => s.Id == id);

    private static double Weight(Rarity r) => r switch
    {
        Rarity.Vanlig => 10,
        Rarity.Uvanlig => 5,
        Rarity.Sjelden => 2.6,
        Rarity.Episk => 1.3,
        _ => 0.7,
    };

    /// <summary>Antall blomster en fullført økt gir: én per kvarter (minst én), pluss én for null fristelser.</summary>
    public static int CountFor(int minutes, int blockAttempts) =>
        Math.Max(1, (int)Math.Round(minutes / 15.0)) + (blockAttempts == 0 && minutes >= 25 ? 1 : 0);

    public static string PickSpecies(Garden g, bool strict, Random rng)
    {
        var options = g.Discovered.Select(Find).Where(s => s != null).Select(s => s!).ToList();
        if (options.Count == 0) return Starters[0];
        double W(FlowerSpecies s) => Weight(s.Rarity) * (strict && s.Rarity != Rarity.Vanlig ? 1.6 : 1);
        var total = options.Sum(W);
        var x = rng.NextDouble() * total;
        foreach (var s in options) { x -= W(s); if (x <= 0) return s.Id; }
        return options[^1].Id;
    }

    /// <summary>Finner en ledig plass: prøver flere tilfeldige punkter og velger det lengst unna naboene.</summary>
    public static (double X, double Y) FindSpot(Garden g, Random rng)
    {
        var recent = g.Flowers.Count > 500 ? g.Flowers.Skip(g.Flowers.Count - 500).ToList() : g.Flowers;
        (double, double) best = (rng.NextDouble(), 0.05 + rng.NextDouble() * 0.93);
        double bestDist = -1;
        for (int i = 0; i < 12; i++)
        {
            double x = 0.02 + rng.NextDouble() * 0.96, y = 0.04 + Math.Pow(rng.NextDouble(), 0.85) * 0.94;
            double nearest = double.MaxValue;
            foreach (var f in recent)
            {
                double dx = f.X - x, dy = (f.Y - y) * 1.6;
                nearest = Math.Min(nearest, dx * dx + dy * dy);
            }
            if (recent.Count == 0) nearest = rng.NextDouble();
            if (nearest > bestDist) { bestDist = nearest; best = (x, y); }
        }
        return best;
    }

    public static PlantedFlower Plant(Garden g, string species, DateTime at, Random rng, string? sessionId = null, bool wilted = false, string? note = null)
    {
        var (x, y) = FindSpot(g, rng);
        var f = new PlantedFlower
        {
            Species = species, X = Math.Round(x, 4), Y = Math.Round(y, 4), Seed = rng.Next(1, int.MaxValue),
            PlantedAt = at, SessionId = sessionId, Wilted = wilted, Note = note,
        };
        g.Flowers.Add(f);
        return f;
    }

    /// <summary>Planter blomster for en ferdig økt. En avbrutt økt gir én visnet blomst.</summary>
    public static List<PlantedFlower> PlantForSession(FokusData d, SessionRecord rec, Random rng)
    {
        var planted = new List<PlantedFlower>();
        var g = d.Garden;
        var note = $"{rec.Name} · {rec.FocusMinutes} min";
        if (rec.Completed)
        {
            int n = CountFor(rec.FocusMinutes, rec.BlockAttempts);
            for (int i = 0; i < n; i++)
                planted.Add(Plant(g, PickSpecies(g, rec.Strict, rng), rec.End.AddSeconds(i), rng, rec.Id, note: note));
        }
        else if (rec.FocusMinutes >= 1)
        {
            planted.Add(Plant(g, PickSpecies(g, false, rng), rec.End, rng, rec.Id, wilted: true, note: "Avbrutt økt"));
        }
        return planted;
    }

    /// <summary>Gamle brukere får engen fylt med blomster fra økter de har fullført før engen fantes.</summary>
    public static void EnsureInitialized(FokusData d, Random rng)
    {
        d.Garden ??= new Garden();
        if (d.Garden.Initialized) return;
        d.Garden.Initialized = true;
        if (d.Garden.Discovered.Count == 0) d.Garden.Discovered.AddRange(Starters);
        foreach (var rec in d.History.Where(r => r.Completed).OrderBy(r => r.End))
            PlantForSession(d, rec, rng);
    }

    /// <summary>Oppdager en ny art for mynter. Planter ett eksemplar med en gang.</summary>
    public static PlantedFlower Discover(FokusData d, string id, DateTime now, Random rng)
    {
        var s = Find(id) ?? throw new FokusException("Ukjent blomst.");
        if (d.Garden.Discovered.Contains(id)) throw new FokusException($"Du har allerede oppdaget {s.Name.ToLowerInvariant()}.");
        var level = Game.LevelFor(Game.TotalXp(d)).Level;
        if (level < s.Level) throw new FokusException($"{s.Name} kan oppdages fra nivå {s.Level}. Du er på nivå {level}.");
        var coins = Game.CoinBalance(d);
        if (coins < s.Price) throw new FokusException($"Du trenger {s.Price - coins} mynter til for å oppdage {s.Name.ToLowerInvariant()}.");
        d.Progress.CoinsSpent += s.Price;
        d.Garden.Discovered.Add(id);
        return Plant(d.Garden, id, now, rng, note: "Ny oppdagelse!");
    }
}
