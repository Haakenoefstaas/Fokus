@echo off
rem Kjorer Fokus i utviklermodus: egen datamappe, falsk hosts-fil, port 47616.
rem Endringer i wwwroot krever omstart. Krever at terminalen kjores som administrator.
cd /d "%~dp0"
dotnet run --project src\Fokus -- --dev fokus-dev 47616
