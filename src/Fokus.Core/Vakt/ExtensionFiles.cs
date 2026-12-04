namespace Fokus.Vakt;

/// <summary>Nettleserutvidelsen ligger inne i programmet og legges ut i en mappe ved installering.</summary>
public static class ExtensionFiles
{
    public static void WriteTo(string dir)
    {
        if (Directory.Exists(dir))
            foreach (var f in Directory.GetFiles(dir)) { try { File.Delete(f); } catch { } }
        Directory.CreateDirectory(dir);

        var asm = typeof(ExtensionFiles).Assembly;
        foreach (var name in asm.GetManifestResourceNames())
        {
            string? file = name.StartsWith("extension/", StringComparison.Ordinal) ? name["extension/".Length..]
                : name == "wwwroot/meadow.js" ? "meadow.js" : null;
            if (file == null) continue;
            using var src = asm.GetManifestResourceStream(name)!;
            using var dst = File.Create(Path.Combine(dir, file));
            src.CopyTo(dst);
        }
    }
}
