using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Fokus.Core;

namespace Fokus.Vakt;

/// <summary>
/// Lokal web-server som bare lytter på 127.0.0.1. Serverer appen og et lite JSON-API.
/// Alle API-kall krever en hemmelig nøkkel (token) i en header, slik at nettsider du besøker
/// ikke kan styre Fokus.
/// </summary>
public class ApiServer(Guard guard)
{
    private readonly HttpListener _listener = new();

    public void Start()
    {
        _listener.Prefixes.Add($"http://127.0.0.1:{guard.Paths.Port}/");
        _listener.Start();
        _ = Task.Run(Loop);
    }

    public void Stop()
    {
        try { _listener.Stop(); } catch { }
    }

    private async Task Loop()
    {
        while (_listener.IsListening)
        {
            HttpListenerContext ctx;
            try { ctx = await _listener.GetContextAsync(); }
            catch { break; }
            _ = Task.Run(() => Handle(ctx));
        }
    }

    private void Handle(HttpListenerContext ctx)
    {
        var req = ctx.Request;
        var res = ctx.Response;
        try
        {
            res.Headers["X-Content-Type-Options"] = "nosniff";
            res.Headers["Referrer-Policy"] = "no-referrer";

            var host = req.Url?.Host ?? "";
            if (host != "127.0.0.1" && host != "localhost") { Send(res, 403, new { error = "Forbudt" }); return; }

            var path = req.Url!.AbsolutePath;
            if (path.StartsWith("/api/", StringComparison.Ordinal))
            {
                res.Headers["Cache-Control"] = "no-store";
                if (path == "/api/ping") { Send(res, 200, new { ok = true, version = Guard.Version }); return; }

                var origin = req.Headers["Origin"];
                bool fromExtension = origin != null && (origin.StartsWith("chrome-extension://", StringComparison.Ordinal) || origin.StartsWith("extension://", StringComparison.Ordinal));

                // Nettleserutvidelsen får bare lese hva som er blokkert og melde fra om forsøk.
                // Den egne headeren gjør at vanlige nettsider ikke kan sende slike forespørsler.
                if (path.StartsWith("/api/extension", StringComparison.Ordinal))
                {
                    if (req.Headers["X-Fokus-Ext"] != "1" || (origin != null && !fromExtension)) { Send(res, 403, new { error = "Forbudt" }); return; }
                    Send(res, 200, ExtensionRoute(req.HttpMethod, path, req));
                    return;
                }

                if (origin != null && origin != $"http://127.0.0.1:{guard.Paths.Port}") { Send(res, 403, new { error = "Forbudt" }); return; }
                if (!TokenOk(req.Headers["X-Fokus-Token"])) { Send(res, 401, new { error = "Ugyldig nøkkel. Åpne Fokus på nytt." }); return; }

                Send(res, 200, Route(req.HttpMethod, path, req));
                return;
            }
            ServeStatic(res, path);
        }
        catch (FokusException e) { Send(res, 400, new { error = e.Message }); }
        catch (JsonException) { Send(res, 400, new { error = "Ugyldig forespørsel." }); }
        catch (Exception e)
        {
            guard.Log("API-feil: " + e);
            try { Send(res, 500, new { error = "Noe gikk galt i vakten: " + e.Message }); } catch { }
        }
    }

    private bool TokenOk(string? given)
    {
        if (string.IsNullOrEmpty(given)) return false;
        var a = Encoding.UTF8.GetBytes(given);
        var b = Encoding.UTF8.GetBytes(guard.Token);
        return a.Length == b.Length && CryptographicOperations.FixedTimeEquals(a, b);
    }

    private object Route(string method, string path, HttpListenerRequest req)
    {
        if (method == "GET")
        {
            return path switch
            {
                "/api/state" => guard.Read(e => StateBuilder.Build(e, guard)),
                "/api/status" => guard.Read(StateBuilder.Status),
                "/api/processes" => Platform.UserProcesses(),
                _ => throw new FokusException("Ukjent adresse."),
            };
        }
        if (method != "POST") throw new FokusException("Ukjent metode.");
        if (req.ContentType?.StartsWith("application/json", StringComparison.OrdinalIgnoreCase) != true)
            throw new FokusException("Forventer JSON.");

        using var reader = new StreamReader(req.InputStream, Encoding.UTF8);
        var body = reader.ReadToEnd();

        T Body<T>() => JsonSerializer.Deserialize<T>(string.IsNullOrWhiteSpace(body) ? "{}" : body, Json.Options)
                       ?? throw new FokusException("Tom forespørsel.");

        object Ok(Action<Engine> change) => guard.Mutate(e => { change(e); return StateBuilder.Build(e, guard); });

        return path switch
        {
            "/api/session/start" => Ok(e =>
            {
                var b = Body<StartRequest>();
                e.StartSession(b.Minutes, b.ListIds ?? new(), b.Strict, b.Name);
            }),
            "/api/session/stop" => Ok(e => e.StopSession()),
            "/api/session/extend" => Ok(e => e.ExtendSession(Body<MinutesRequest>().Minutes)),
            "/api/lists" => Ok(e => e.UpsertList(Body<BlockList>())),
            "/api/lists/delete" => Ok(e => e.DeleteList(Body<IdRequest>().Id)),
            "/api/schedules" => Ok(e => e.UpsertSchedule(Body<Schedule>())),
            "/api/schedules/delete" => Ok(e => e.DeleteSchedule(Body<IdRequest>().Id)),
            "/api/schedules/skip" => Ok(e => e.SkipNext(Body<IdRequest>().Id)),
            "/api/schedules/unskip" => Ok(e => e.UnskipNext(Body<IdRequest>().Id)),
            "/api/settings" => Ok(e => e.UpdateSettings(Body<Settings>())),
            "/api/garden/discover" => Ok(e => e.DiscoverFlower(Body<IdRequest>().Id)),
            _ => throw new FokusException("Ukjent adresse."),
        };
    }

    private object ExtensionRoute(string method, string path, HttpListenerRequest req)
    {
        guard.ExtensionSeen = DateTime.Now;
        if (method == "GET" && path == "/api/extension") return guard.Read(StateBuilder.Extension);
        if (method == "POST" && path == "/api/extension/attempt")
        {
            using var reader = new StreamReader(req.InputStream, Encoding.UTF8);
            var body = JsonSerializer.Deserialize<SiteRequest>(reader.ReadToEnd(), Json.Options);
            var site = HostsFile.NormalizeDomain(body?.Site ?? "");
            if (site.Length > 0) guard.RegisterSiteAttempt(site);
            return new { ok = true };
        }
        throw new FokusException("Ukjent adresse.");
    }

    private record SiteRequest(string? Site);
    private record StartRequest(int Minutes, List<string>? ListIds, bool Strict, string? Name);
    private record MinutesRequest(int Minutes);
    private record IdRequest(string Id);

    // ------------------------------------------------------------------ Filer

    private static readonly Dictionary<string, string> ContentTypes = new()
    {
        [".html"] = "text/html; charset=utf-8",
        [".css"] = "text/css; charset=utf-8",
        [".js"] = "text/javascript; charset=utf-8",
        [".svg"] = "image/svg+xml",
        [".png"] = "image/png",
        [".ico"] = "image/x-icon",
    };

    private static void ServeStatic(HttpListenerResponse res, string path)
    {
        if (path == "/") path = "/index.html";
        var name = "wwwroot" + path;
        var ext = Path.GetExtension(path).ToLowerInvariant();
        using var stream = typeof(ApiServer).Assembly.GetManifestResourceStream(name);
        if (stream == null || !ContentTypes.TryGetValue(ext, out var type))
        {
            res.StatusCode = 404;
            res.Close();
            return;
        }
        res.ContentType = type;
        res.Headers["Cache-Control"] = "no-cache";
        if (ext == ".html")
            res.Headers["Content-Security-Policy"] =
                "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'";
        using var ms = new MemoryStream();
        stream.CopyTo(ms);
        res.ContentLength64 = ms.Length;
        res.OutputStream.Write(ms.GetBuffer(), 0, (int)ms.Length);
        res.Close();
    }

    private static void Send(HttpListenerResponse res, int status, object body)
    {
        var bytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(body, Json.Compact));
        res.StatusCode = status;
        res.ContentType = "application/json; charset=utf-8";
        res.ContentLength64 = bytes.Length;
        res.OutputStream.Write(bytes);
        res.Close();
    }
}
