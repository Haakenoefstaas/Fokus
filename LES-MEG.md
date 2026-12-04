# 🌱 Fokus

Et fokussenter for Windows. Fokus blokkerer apper og nettsider mens du jobber og gjør studiene til et spill med XP, nivåer, streaks og prestasjoner.

## Kom i gang

**1. Installer .NET 8 SDK** (gratis, én gang). Åpne terminalen og kjør:

```
winget install Microsoft.DotNet.SDK.8
```

Lukk terminalen og åpne den på nytt etterpå.

**2. Bygg programmet.** Dobbeltklikk `bygg.cmd`. Skriptet kjører testene og lager `ferdig\Fokus.exe` (ca. 30–40 MB, med alt inkludert).

**3. Start Fokus.** Dobbeltklikk `ferdig\Fokus.exe`. Første gang spør den om lov til å installere, og Windows ber om administratortilgang. Da skjer dette:

- programmet kopieres til `C:\Program Files\Fokus`
- en bakgrunnsvakt registreres og starter automatisk med Windows
- Fokus legges i startmenyen og under *Innstillinger → Apper*

Etter det åpner du Fokus fra startmenyen som en vanlig app.

> **Alternativ uten å installere SDK:** Legg mappen på GitHub. Workflowen i `.github/workflows/bygg.yml` bygger da `Fokus.exe` automatisk. Du laster den ned under *Actions → siste kjøring → Artifacts*.

## Hva den kan

| | |
|---|---|
| ⏱️ **Fokusøkter** | Velg varighet, hva som skal blokkeres og eventuelt streng modus. Underveis ser du en nedtelling med fremdriftsring. |
| 📅 **Timeplan** | Gjentakende økter (f.eks. hverdager 08:15–16:00) som starter og slutter av seg selv. Vises i en ukeoversikt. Du kan hoppe over én gang. |
| 🚫 **Blokklister** | Grupper av apper og nettsider. Ferdige pakker for sosiale medier, video, nyheter, spill og shopping. Du kan også velge blant programmene som kjører. |
| 🔒 **Streng modus** | Økta kan ikke avbrytes, forkortes eller endres, og Fokus kan ikke avinstalleres mens den pågår. Gir +20 % XP. |
| ⭐ **XP og nivåer** | 1 XP per minutt. Titlene går fra *Nybegynner* via *Flytmester* og *Zen-munk* til *Legende*. |
| 🔥 **Streaks** | Antall dager på rad du har nådd dagsmålet. |
| 🏆 **Prestasjoner** | 19 stykker, f.eks. *Maraton*, *Morgenfugl*, *Urokkelig* og *Månedsmester*. |
| 🪙 **Mynter** | 1 mynt per 5 minutter. Myntene skal brukes til basebyggingen senere. |
| 📊 **Statistikk** | Kalender med de siste 20 ukene, ukesgraf og historikk. |

### Regler i spillet

- Bare fullførte økter gir XP og mynter. Avbryter du, får du ingenting.
- Økter på 25 minutter eller mer gir +10 % hvis du ikke har prøvd å åpne noe blokkert.
- Tid da PC-en var av eller i dvale, trekkes fra. Du kan altså ikke starte en økt på 8 timer, slå av PC-en og få full XP.

## Slik er det bygd

```
┌──────────────────────┐   HTTP + hemmelig nøkkel   ┌───────────────────────────┐
│  Appvinduet          │ ─────────────────────────▶ │  Vakten  (Fokus.exe --vakt)│
│  (Edge i app-modus,  │   127.0.0.1:47615          │  kjører som SYSTEM         │
│   HTML/CSS/JS)       │ ◀───────────────────────── │  • lukker blokkerte apper  │
└──────────────────────┘        JSON-tilstand       │  • skriver hosts-filen     │
                                                    │  • styrer økter og XP      │
                                                    │  • lagrer C:\ProgramData\  │
                                                    │    Fokus\data.json         │
                                                    └───────────────────────────┘
```

- **Vakten** startes av Oppgaveplanleggeren ved oppstart og kjører som SYSTEM. Derfor kan den lukke apper og endre hosts-filen uten å spørre deg, og den er vanskelig å drepe. Den sjekker hvert 2. sekund.
- **Appvinduet** er en lokal nettside som åpnes i Edge uten adresselinje, så den ser ut som en vanlig app. Vinduet kan lukkes uten at blokkeringen stopper.
- **Sikkerhet:** API-et svarer bare på `127.0.0.1` og krever en tilfeldig nøkkel. Nøkkelen ligger i en fil som bare kan leses lokalt. Dermed kan ikke nettsider du besøker styre Fokus. Selve programmet ligger i Program Files, så det kan ikke byttes ut uten admin-tilgang.

### Mapper

```
src/Fokus/
  Core/        Ren logikk (ingen filer/prosesser) – lett å teste
    Models.cs     Datamodellene
    Engine.cs     Økter, tidsplaner, streng modus
    Game.cs       XP, nivåer, streaks, prestasjoner   ← her bygger du videre på spillet
    HostsFile.cs  Endrer hosts-filen trygt
    Store.cs      Lagring til JSON
  Vakt/        Bakgrunnsvakten
    Guard.cs      Hovedløkka
    ApiServer.cs  Lokal web-server + API
    StateBuilder.cs  Det appen får se
    Platform.cs   Prosesser og DNS
  Oppsett/     Installering, avinstallering, oppstart
  wwwroot/     Grensesnittet (index.html, app.css, app.js)
tests/         Tester for kjernen
```

## Utvikle videre

- **Tester:** `dotnet run --project tests/Fokus.Tests`
- **Utviklermodus:** Kjør `utvikle.cmd` i en terminal som er startet som administrator. Den bruker en egen datamappe og en falsk hosts-fil, så du kan teste uten å røre den ekte installasjonen. Appen åpnes på port 47616.
- **Ny prestasjon:** Legg til én linje i `Game.Achievements`. Den vises og låses opp automatisk.
- **Basebygging:** Myntene telles allerede (`progress.coins`), og `Progress.CoinsSpent` er klar til bruk. Neste steg er en ny visning i `app.js` (f.eks. et rutenett tegnet på `<canvas>`), et API-endepunkt for å kjøpe bygninger, og en liste over bygg i `FokusData`.

## Verdt å vite

- Er en nettside allerede åpen, kan den virke litt til. Last inn siden på nytt. Hjelper ikke det, kan du slå av «Sikker DNS» i nettleseren.
- Edge kan ikke blokkeres som app, fordi Fokus-vinduet selv kjører i Edge. Nettsidene blokkeres uansett i alle nettlesere.
- Du er administrator på din egen PC, så det går alltid an å jukse, for eksempel ved å slette oppgaven i Oppgaveplanleggeren. Fokus gjør det bare tungvint nok til at du lar være.
- Hvis Windows Defender reagerer på at hosts-filen endres, kan du tillate det.
- **Avinstaller:** *Innstillinger → Apper → Fokus*. Du velger selv om historikken skal beholdes.
