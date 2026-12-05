# 🌱 Fokus

Et fokussenter for Windows og Mac. Fokus blokkerer apper og nettsider mens du jobber. Hver fullførte økt får det til å vokse blomster på din egen blomstereng.

## Installere og oppdatere

**Første gang:** Last ned `Fokus.exe` fra siste utgivelse under [Releases](../../releases/latest) og dobbeltklikk den. Fokus installerer seg selv i `C:\Program Files\Fokus` (Windows spør om admin-tilgang) og havner i startmenyen.

**Oppdateringer:** Fokus ser selv etter nye versjoner på GitHub. Når det finnes en, dukker «Oppdater til x.y.z» opp i tittellinjen, og ett klikk laster den ned og installerer den. Historikken, engen og innstillingene beholdes.

### Mac

Last ned `Fokus.dmg` fra siste utgivelse, åpne den og dra Fokus til Programmer-mappen. Fokus er ikke notarisert hos Apple (det koster 99 dollar i året), så første gang må du godkjenne den:

1. Åpne Fokus. macOS sier at den ikke kan bekrefte appen. Trykk **Ferdig**.
2. Gå til **Systeminnstillinger → Personvern og sikkerhet**, bla ned og trykk **Åpne likevel**.
3. Fokus ber om passordet ditt for å installere bakgrunnstjenesten som gjør blokkeringen.

Fokus legger seg i menylinjen med nedtelling under økter. Avinstaller via **Fokus → Avinstaller Fokus …** i menylinjen.

## Hva den kan

| | |
|---|---|
| **Fokusøkter** | Velg varighet med glidebryter, hva som skal blokkeres, og eventuelt streng modus. Underveis vokser en knopp i engen. |
| **Blomsterengen** | Hver fullført økt planter blomster: omtrent én per kvarter, pluss én ekstra hvis du ikke prøvde å åpne noe blokkert. Engen følger døgnet: dag, solnedgang og stjernenatt med ildfluer. |
| **Herbariet** | 20 arter, fra prestekrage til nordlysblomst. Nye arter kjøpes med mynter og krever et visst nivå. Hver art er en botanisk tegning med latinsk navn. |
| **Timeplan** | Faste økter som starter og slutter av seg selv, vist i en ukeoversikt. |
| **Blokkering** | Ferdige lister med ett klikk (sosiale medier, video, spill, nyheter, shopping, meldinger), eller dine egne. |
| **Streng modus** | Kan ikke avbrytes, forkortes eller avinstalleres mens den pågår. Gir +20 % XP og større sjanse for sjeldne blomster. |
| **Spillet** | XP og nivåer, streaks for dagsmålet, 24 prestasjoner og mynter. Avbrutte økter gir ingenting og etterlater en visnet blomst. |
| **Nettleserutvidelse** | For Chrome og Edge. Blokkerte nettsider viser en egen Fokus-side med nedtelling og engen din i stedet for «ingen internettforbindelse», og forsøkene telles. Oppsett: *Innstillinger → Nettleserutvidelse*. |
| **I bakgrunnen** | Lukker du vinduet, legger Fokus seg ved klokka og varsler når økter starter og slutter. Den kan også starte sammen med Windows. |

## Slik er det bygd

```
Fokus.exe (appen)                         Fokus.exe --vakt (kjører som SYSTEM)
┌─────────────────────────────┐  HTTP    ┌──────────────────────────────┐
│ Eget vindu (WinForms)       │ ───────▶ │ lukker blokkerte apper       │
│  └ WebView2 med             │ 127.0.0.1│ skriver hosts-filen          │
│    HTML/CSS/JS + canvas-eng │ ◀─────── │ økter, XP, engen             │
│ Ikon ved klokka + varsler   │  JSON    │ C:\ProgramData\Fokus\data.json│
└─────────────────────────────┘          └──────────────────────────────┘
```

```
src/
  Fokus.Core/       Alt som kan testes på alle systemer
    Core/             Logikk: økter (Engine), spill (Game), engen (Flowers), hosts-fil, lagring
    Vakt/             Bakgrunnsvakten og det lokale API-et
    wwwroot/          Grensesnittet: app.js, app.css, meadow.js (all kunst tegnes her)
  Fokus/            Windows-appen: vindu, installering, oppdatering
  Fokus.Daemon/     Vakten for macOS (kjører som root via launchd)
  Fokus.Dev/        Kjør vakten lokalt uten admin, for utvikling
extension/          Nettleserutvidelsen (Chrome/Edge). Pakkes inn i Fokus.exe og legges i
                    C:\Program Files\Fokus\Nettleserutvidelse ved installering.
mac/                Mac-appen (Swift + WKWebView), installasjonsskript, ikon og DMG-bakgrunn.
                    build.sh bygger Fokus.app og Fokus.dmg (kjøres automatisk på GitHub sin Mac).
tests/              Tester for kjernen
```

## Veien videre

Ideer og neste steg står i [VEIKART.md](VEIKART.md).

## Utvikle

- **Tester:** `dotnet run --project tests/Fokus.Tests`
- **Prøv grensesnittet:** `utvikle.cmd`, og åpne lenken den skriver ut, i nettleseren. Den bruker en egen datamappe og en falsk hosts-fil.
- **Bygg exe lokalt:** `bygg.cmd` → `ferdig\Fokus.exe`
- **Lag en ny versjon:** Øk `Version` i `Directory.Build.props` og push til `main`. GitHub bygger, tester og publiserer utgivelsen `v0.2.1` med `Fokus.exe` automatisk, og appene tilbyr oppdateringen. Pushes uten ny versjon bygges og testes, men publiseres ikke.
- **Ny blomst:** Legg arten til i `Flowers.Catalog` (navn, pris, nivå) og utseendet i `ART` i `meadow.js`.
- **Ny prestasjon:** Én linje i `Game.Achievements`.
- **Teste utvidelsen:** `dotnet run --project src/Fokus.Dev -- --utvidelse ut-mappe` legger ut utvidelsen (med `meadow.js`), som kan lastes inn upakket. Husk «Last inn på nytt» på utvidelsessiden etter endringer.

## Verdt å vite

- Er en nettside allerede åpen, kan den virke litt til. Last inn siden på nytt.
- Edge kan ikke blokkeres som app, fordi Fokus-vinduet selv bruker Edge-motoren. Nettsider blokkeres uansett i alle nettlesere.
- Du er administrator på din egen PC, så det går alltid an å jukse. Fokus gjør det bare tungvint nok til at du lar være.
- Tid PC-en er av eller i dvale, teller ikke som fokustid.
- **Avinstaller:** *Innstillinger → Apper → Fokus*.
