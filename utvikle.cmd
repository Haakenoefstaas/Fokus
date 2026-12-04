@echo off
rem Kjorer Fokus i utviklermodus: egen datamappe, falsk hosts-fil, port 47616.
rem Apne lenken som skrives ut i nettleseren. Endringer i wwwroot krever omstart.
cd /d "%~dp0"
dotnet run --project src\Fokus.Dev -- fokus-dev 47616
