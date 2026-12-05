# 🗺️ Veikart for Fokus

Ideer og neste steg, sortert etter område. Kryss av (`[x]`) etter hvert som ting blir ferdig.

## Mitt forslag til rekkefølge

1. Bruk Fokus selv gjennom eksamensperioden, og noter hva som irriterer.
2. Robusthet: automatiske Windows-tester, vakthund og sikkerhetskopi.
3. Pomodoro, fag og minitimer.
4. Årstider, pynt og besøkende i engen.
5. Når den skal deles: engelsk, velkomstguide, nytt navn, signatur og nettside.
6. Mac, mobil og butikker, hvis folk faktisk bruker den.

---

## 1. Gjøre den solid
- [ ] Automatiske tester på ekte Windows i GitHub-byggingen: installer, start økt, sjekk at apper lukkes og nettsider blokkeres
- [ ] Vakthund: vakten starter seg selv igjen hvis den krasjer eller blir drept
- [ ] Rydd hosts-filen hvis vakten forsvinner midt i en økt og ikke kommer tilbake
- [ ] Krasjrapporter lagret lokalt, med «Kopier rapport»-knapp
- [ ] Sikkerhetskopi og eksport/import av data (historikk, eng, innstillinger)
- [ ] Gå tilbake til forrige versjon hvis en oppdatering ikke starter

## 2. Fokusøktene
- [ ] Pomodoro: fokus/pause på repeat, lang pause etter fire runder, blokkering opphevet i pausene
- [ ] Fag og emner på økter, statistikk per fag, egen blomsterfarge per fag
- [ ] Oppgaveliste i økta med avkryssing
- [ ] Flytende minitimer som alltid ligger øverst
- [ ] Fremdrift på Fokus-ikonet i oppgavelinjen
- [ ] Slå på Windows «Ikke forstyrr» automatisk under økter
- [ ] Ambient lyder (regn, kafé, skog, hvit støy), som kan mikses
- [ ] Smarte forslag («Du starter ofte rundt 13 – lage en fast økt?»)
- [ ] Kalenderkobling (Google/Outlook): eksamener og forelesninger blir planlagte økter, nedtelling til eksamen
- [ ] Friksjon før avbrudd: skriv en grunn eller vent 30 sekunder

## 3. Engen og spillet
- [ ] Årstider: snø og frost om vinteren, vårblomster, høstfarger
- [ ] Vær: regn, tåke og vind
- [ ] Pynt for mynter: benk, steingjerde, bikube, fuglebad, lysthus, stier
- [ ] Besøkende ved milepæler: rådyr etter 7 dagers streak, rev etter 30, bier ved sjeldne blomster
- [ ] Sjeldne fargevarianter (hvit blåklokke, gyllen valmue …)
- [ ] Nye landskap på høye nivåer: fjell, strand, skog
- [ ] Streak-frys som kan kjøpes
- [ ] Ukentlige utfordringer med ekstra mynter
- [ ] Fotomodus: lagre eller del et bilde av engen
- [ ] Engen som (levende) skrivebordsbakgrunn
- [ ] Senere, krever server: venner, felles eng, se engen til en kompis

## 4. Design og opplevelse
- [ ] Velkomstguide første gang appen åpnes
- [ ] Engelsk språk
- [ ] Lyst tema
- [ ] Tastatursnarveier og bedre tilgjengelighet
- [ ] Varsler med knapper («Start 5 min pause / ny økt»)
- [ ] Lyd når en økt er ferdig og når en blomst plantes

## 5. Blokkering
- [ ] Hvitelistemodus: blokker alt unntatt utvalgte sider (Blackboard, Overleaf, dokumentasjon …)
- [ ] Tidsbudsjett per app/nettside, også utenfor økter (f.eks. maks 30 min YouTube per dag)
- [ ] «Alltid blokkert»-liste
- [ ] Bedre blokkering av Edge (er nå unntatt fordi Fokus-vinduet bruker Edge-motoren)

## 6. Nettleserutvidelsen
- [ ] Publisere i Chrome-butikken (oppdaterer seg selv, kan også installeres i Edge)
- [ ] Laste opp nye versjoner til butikken automatisk fra GitHub
- [ ] Firefox-versjon
- [ ] Delvis blokkering: bare Shorts og anbefalinger på YouTube
- [ ] Fokus-fane: ny fane viser engen og pågående økt

## 7. Mac og Linux
- [x] Mac-app som viser grensesnittet (Swift + WKWebView, menylinje-ikon, DMG)
- [x] Vakten som Mac-tjeneste (launchd), med automatisk test på GitHub sin Mac
- [ ] Signering og notarisering hos Apple (Apple Developer-programmet, 99 dollar/år), ellers må brukerne godkjenne appen via Systeminnstillinger
- [ ] Linux-versjon (enkelt teknisk, få brukere)

## 8. Mobil
- [ ] Enkel mobilside som viser økta og engen, og minner deg på å legge bort telefonen
- [ ] Android-app som blokkerer apper
- [ ] iPhone-app med Apples skjermtid-API (krever Apple Developer-kontoen)

## 9. Lansering
- [ ] Nettside på GitHub Pages: skjermbilder, video av engen, nedlastingsknapp, FAQ om Windows-advarselen
- [ ] Personvernside («ingenting forlater PC-en din»)
- [ ] Eget, søkbart navn
- [ ] Åpen kildekode (MIT-lisens)
- [ ] Gratis signatur via SignPath Foundation (krever MIT/åpen lisens og tofaktorinnlogging på GitHub)
- [ ] Publisere på winget
- [ ] Microsoft Store-versjon uten systemvakt (nettsider blokkeres av utvidelsen)
- [ ] Spre ordet: studentmiljøet, r/GetStudying, studytok, Product Hunt

---

## Ferdig ✅
- [x] Blokkering av apper og nettsider med en bakgrunnsvakt som kjører som SYSTEM
- [x] Fokusøkter, planlagte økter og streng modus
- [x] XP, nivåer, streaks, prestasjoner og mynter
- [x] Blomstereng som vokser med øktene, landskap som følger døgnet
- [x] Herbarium med 20 arter som kan oppdages for mynter
- [x] Eget appvindu med egen tittellinje, ikon ved klokka, varsler og oppstart med Windows
- [x] Design i Windows 11-stil
- [x] Automatiske utgivelser og oppdateringer fra GitHub
- [x] Nettleserutvidelse for Chrome og Edge med egen blokkeringsside
- [x] Mac-versjon som DMG (ikke notarisert ennå)
