using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Security.Principal;

namespace Fokus.Oppsett;

/// <summary>Kall rett inn i Windows: meldingsbokser, admin-rettigheter og vindusramme.</summary>
[SupportedOSPlatform("windows")]
public static class Native
{
    // ------------------------------------------------------------------ Meldingsbokser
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

    // ------------------------------------------------------------------ Admin
    public static bool IsAdmin()
    {
        using var id = WindowsIdentity.GetCurrent();
        return new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator);
    }

    /// <summary>Starter et program som administrator (UAC-spørsmål) og venter. Null hvis brukeren sa nei.</summary>
    public static int? RunElevated(string args, string? exe = null)
    {
        try
        {
            using var p = Process.Start(new ProcessStartInfo(exe ?? Environment.ProcessPath!, args)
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

    // ------------------------------------------------------------------ Vindusramme
    public const int WM_NCCALCSIZE = 0x0083, WM_NCLBUTTONDOWN = 0x00A1, HTCAPTION = 2;

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    public struct NCCALCSIZE_PARAMS { public RECT Rgrc0, Rgrc1, Rgrc2; public IntPtr Lppos; }

    [DllImport("user32.dll")] public static extern bool ReleaseCapture();
    [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern int GetSystemMetricsForDpi(int index, uint dpi);
    [DllImport("user32.dll")]
    public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    public const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOZORDER = 0x4, SWP_FRAMECHANGED = 0x20;

    /// <summary>Hvor mye av et maksimert vindu som havner utenfor skjermen (rammen).</summary>
    public static int FrameThickness(IntPtr hwnd)
    {
        var dpi = GetDpiForWindow(hwnd);
        if (dpi == 0) dpi = 96;
        const int SM_CYFRAME = 33, SM_CXPADDEDBORDER = 92;
        return GetSystemMetricsForDpi(SM_CYFRAME, dpi) + GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi);
    }

    /// <summary>Mørk ramme, avrundede hjørner (Windows 11) og diskret kantfarge.</summary>
    public static void StyleWindow(IntPtr hwnd)
    {
        try
        {
            int dark = 1;
            DwmSetWindowAttribute(hwnd, 20, ref dark, sizeof(int));           // DWMWA_USE_IMMERSIVE_DARK_MODE
            int round = 2;
            DwmSetWindowAttribute(hwnd, 33, ref round, sizeof(int));          // DWMWA_WINDOW_CORNER_PREFERENCE
            int border = 0x00261F1A;                                           // BGR
            DwmSetWindowAttribute(hwnd, 34, ref border, sizeof(int));         // DWMWA_BORDER_COLOR
        }
        catch { /* eldre Windows: ignorer */ }
    }
}
