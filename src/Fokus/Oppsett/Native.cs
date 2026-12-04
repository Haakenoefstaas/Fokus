using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Security.Principal;

namespace Fokus.Oppsett;

[SupportedOSPlatform("windows")]
public static class Native
{
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int MessageBoxW(IntPtr hWnd, string text, string caption, uint type);

    private const uint MB_OK = 0x0, MB_YESNO = 0x4, MB_YESNOCANCEL = 0x3;
    private const uint MB_ICONINFO = 0x40, MB_ICONWARNING = 0x30, MB_ICONERROR = 0x10, MB_ICONQUESTION = 0x20;
    private const uint MB_TOPMOST = 0x40000, MB_SETFOREGROUND = 0x10000;
    public const int IDYES = 6, IDNO = 7, IDCANCEL = 2;

    private static int Box(string text, uint type) =>
        MessageBoxW(IntPtr.Zero, text, "Fokus", type | MB_TOPMOST | MB_SETFOREGROUND);

    public static void Info(string text) => Box(text, MB_OK | MB_ICONINFO);
    public static void Error(string text) => Box(text, MB_OK | MB_ICONERROR);
    public static void Warn(string text) => Box(text, MB_OK | MB_ICONWARNING);
    public static bool Ask(string text) => Box(text, MB_YESNO | MB_ICONQUESTION) == IDYES;
    public static int AskYesNoCancel(string text) => Box(text, MB_YESNOCANCEL | MB_ICONQUESTION);

    public static bool IsAdmin()
    {
        using var id = WindowsIdentity.GetCurrent();
        return new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator);
    }

    /// <summary>Starter seg selv på nytt som administrator (UAC-spørsmål) og venter. Returnerer exit-koden, eller null hvis brukeren sa nei.</summary>
    public static int? RunElevated(string args)
    {
        try
        {
            using var p = Process.Start(new ProcessStartInfo(Environment.ProcessPath!, args)
            {
                UseShellExecute = true,
                Verb = "runas",
            });
            p!.WaitForExit();
            return p.ExitCode;
        }
        catch (Win32Exception e) when (e.NativeErrorCode == 1223) // brukeren trykket Nei
        {
            return null;
        }
    }
}
