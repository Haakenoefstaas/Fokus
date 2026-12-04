using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Fokus.Core;

public static class Json
{
    public static readonly JsonSerializerOptions Options = Create(indented: true);
    public static readonly JsonSerializerOptions Compact = Create(indented: false);

    private static JsonSerializerOptions Create(bool indented)
    {
        var o = new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            PropertyNameCaseInsensitive = true,
            WriteIndented = indented,
            Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        };
        o.Converters.Add(new JsonStringEnumConverter());
        return o;
    }
}

/// <summary>Leser og lagrer FokusData trygt (skriver til temp-fil og bytter, så filen aldri blir halvskrevet).</summary>
public class Store(string path)
{
    public string Path { get; } = path;

    public FokusData Load()
    {
        if (!File.Exists(Path)) return FokusData.CreateDefault();
        try
        {
            var text = File.ReadAllText(Path, Encoding.UTF8);
            var data = JsonSerializer.Deserialize<FokusData>(text, Json.Options) ?? FokusData.CreateDefault();
            data.Progress ??= new Progress();
            data.Settings ??= new Settings();
            data.Garden ??= new Garden();
            return data;
        }
        catch (Exception)
        {
            // Ødelagt fil: ta vare på den og start på nytt i stedet for å krasje
            var backup = Path + ".odelagt-" + DateTime.Now.ToString("yyyyMMdd-HHmmss");
            try { File.Copy(Path, backup, overwrite: true); } catch { }
            return FokusData.CreateDefault();
        }
    }

    public void Save(FokusData data)
    {
        var dir = System.IO.Path.GetDirectoryName(Path);
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
        var tmp = Path + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(data, Json.Options), new UTF8Encoding(false));
        File.Move(tmp, Path, overwrite: true);
    }
}
