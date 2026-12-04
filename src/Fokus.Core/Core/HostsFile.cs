using System.Text;

namespace Fokus.Core;

/// <summary>Legger inn og fjerner Fokus sin blokk i hosts-filen. Rører ikke resten av filen.</summary>
public static class HostsFile
{
    public const string MarkerStart = "# >>> FOKUS START - ikke rediger mellom disse linjene";
    public const string MarkerEnd = "# <<< FOKUS SLUTT";

    public static string NormalizeDomain(string input)
    {
        var d = (input ?? "").Trim().ToLowerInvariant();
        var scheme = d.IndexOf("://", StringComparison.Ordinal);
        if (scheme >= 0) d = d[(scheme + 3)..];
        var cut = d.IndexOfAny(new[] { '/', ':', '?', '#', ' ' });
        if (cut >= 0) d = d[..cut];
        d = d.Trim('.');
        if (d.StartsWith("www.")) d = d[4..];
        // Bare gyldige vertsnavn-tegn
        if (d.Length == 0 || d.Length > 253 || !d.Contains('.')) return "";
        foreach (var c in d)
            if (!(char.IsAsciiLetterOrDigit(c) || c == '-' || c == '.')) return "";
        if (d.All(c => char.IsAsciiDigit(c) || c == '.')) return "";   // IP-adresser hører ikke hjemme her
        return d;
    }

    /// <summary>Alle vertsnavn som skal blokkeres for en liste med domener.</summary>
    public static List<string> ExpandDomains(IEnumerable<string> sites)
    {
        var result = new List<string>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var s in sites)
        {
            var d = NormalizeDomain(s);
            if (d.Length == 0) continue;
            foreach (var v in new[] { d, "www." + d, "m." + d })
                if (seen.Add(v)) result.Add(v);
        }
        return result;
    }

    /// <summary>Returnerer ny filtekst: originalen uten gammel Fokus-blokk, pluss ny blokk hvis det er noe å blokkere.</summary>
    public static string Apply(string original, IEnumerable<string> sites)
    {
        var lines = original.Replace("\r\n", "\n").Split('\n').ToList();
        var kept = new List<string>();
        bool inside = false;
        foreach (var l in lines)
        {
            if (l.TrimEnd() == MarkerStart) { inside = true; continue; }
            if (l.TrimEnd() == MarkerEnd) { inside = false; continue; }
            if (!inside) kept.Add(l);
        }
        while (kept.Count > 0 && kept[^1].Trim().Length == 0) kept.RemoveAt(kept.Count - 1);

        var hosts = ExpandDomains(sites);
        if (hosts.Count > 0)
        {
            kept.Add("");
            kept.Add(MarkerStart);
            foreach (var h in hosts)
            {
                kept.Add("0.0.0.0 " + h);
                kept.Add(":: " + h);
            }
            kept.Add(MarkerEnd);
        }
        var sb = new StringBuilder();
        foreach (var l in kept) sb.Append(l).Append("\r\n");
        return sb.ToString();
    }
}
