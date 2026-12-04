@echo off
setlocal
cd /d "%~dp0"
echo.
echo  === Bygger Fokus ===
echo.
where dotnet >nul 2>nul
if errorlevel 1 (
  echo  Fant ikke .NET SDK. Installer den forst med:
  echo.
  echo      winget install Microsoft.DotNet.SDK.8
  echo.
  echo  Lukk og apne terminalen pa nytt etterpa, og kjor bygg.cmd igjen.
  pause
  exit /b 1
)

echo  Kjorer tester ...
dotnet run --project tests\Fokus.Tests -c Release
if errorlevel 1 (
  echo  Testene feilet - bygger ikke.
  pause
  exit /b 1
)

echo.
echo  Lager Fokus.exe ...
dotnet publish src\Fokus\Fokus.csproj -c Release -r win-x64 --self-contained true ^
  -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true ^
  -p:EnableCompressionInSingleFile=true -p:DebugType=none -o ferdig
if errorlevel 1 (
  echo  Byggingen feilet.
  pause
  exit /b 1
)

echo.
echo  Ferdig! Programmet ligger i:  %~dp0ferdig\Fokus.exe
echo  Dobbeltklikk det for a installere og starte Fokus.
echo.
pause
