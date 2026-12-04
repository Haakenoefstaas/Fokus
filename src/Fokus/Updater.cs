using System.Net.Http.Headers;
using System.Reflection;
using System.Runtime.Versioning;
using System.Text.Json;

namespace Fokus;

/// <summary>Ser etter nye versjoner på GitHub og laster dem ned.</summary>
[SupportedOSPlatform("windows")]
public static class Updater
{
    private const string Repo = "Haakenoefstaas/fokus";

    public record Release(string Version, string DownloadUrl, string Notes);

    public static Version Current =>
        Assembly.GetEntryAssembly()?.GetName().Version ?? new Version(0, 0, 0);

    public static string CurrentVersion => $"{Current.Major}.{Current.Minor}.{Current.Build}";

    private static HttpClient Client()
    {
        var http = new HttpClient { Timeout = TimeSpan.FromMinutes(5) };
        http.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("Fokus", CurrentVersion));
        http.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
        return http;
    }

    /// <summary>Nyeste versjon hvis den er nyere enn denne, ellers null.</summary>
    public static async Task<Release?> CheckAsync()
    {
        using var http = Client();
        using var res = await http.GetAsync($"https://api.github.com/repos/{Repo}/releases/latest");
        if ((int)res.StatusCode == 404) return null; // ingen utgivelser ennå
        res.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var root = doc.RootElement;
        var tag = root.GetProperty("tag_name").GetString() ?? "";
        if (!System.Version.TryParse(tag.TrimStart('v', 'V'), out var latest)) return null;
        if (Normalize(latest) <= Normalize(Current)) return null;
        string? url = null;
        foreach (var a in root.GetProperty("assets").EnumerateArray())
            if (string.Equals(a.GetProperty("name").GetString(), "Fokus.exe", StringComparison.OrdinalIgnoreCase))
                url = a.GetProperty("browser_download_url").GetString();
        if (url == null) return null;
        var notes = root.TryGetProperty("body", out var b) ? b.GetString() ?? "" : "";
        return new Release($"{latest.Major}.{latest.Minor}.{Math.Max(0, latest.Build)}", url, notes);
    }

    private static Version Normalize(Version v) => new(v.Major, v.Minor, Math.Max(0, v.Build));

    public static async Task<string> DownloadAsync(Release r)
    {
        var dir = Path.Combine(Path.GetTempPath(), "Fokus-oppdatering");
        Directory.CreateDirectory(dir);
        var file = Path.Combine(dir, $"Fokus-{r.Version}.exe");
        using var http = Client();
        using var res = await http.GetAsync(r.DownloadUrl, HttpCompletionOption.ResponseHeadersRead);
        res.EnsureSuccessStatusCode();
        await using (var fs = File.Create(file))
            await res.Content.CopyToAsync(fs);
        if (new FileInfo(file).Length < 1_000_000) throw new Exception("Nedlastingen ser ufullstendig ut.");
        return file;
    }
}
