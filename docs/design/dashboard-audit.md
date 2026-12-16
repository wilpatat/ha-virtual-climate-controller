# Dashboard-audit: dubbelingen, inconsistenties en toets tegen de ontwerpregels

Stand 16-17 december 2026, dev-paneel (`vcc-panel-dev.js`), branch
`claude/vcc-ui-phase0-dev-panel`. Twee delen: (1) een audit op dubbelingen en
inconsistenties over het hele paneel, (2) een toetsing van elke regel uit
`docs/dashboard-richtlijnen.md` sectie 12 tegen de huidige UI, met voor elke regel een
resultaat en, bij een afwijking, wat er is aangepast (UI of regel) en waarom. Een
aanpassing is alleen in de UI of de regel zelf gedaan als het geen echte
tegenstelling was; bij een echte keuze staat die hieronder als genummerde vraag.

Getest op 1530×940, 1280×800 en 375px (mobiel) tijdens deze en eerdere rondes
(zie CLAUDE.md-geschiedenis per ronde voor de losse live-verificaties); deze audit
herhaalt niet elke losse controle maar legt het eindresultaat en de bevindingen vast.

## Deel 1: dubbelingen en inconsistenties

| # | Bevinding | Status |
|---|---|---|
| 1 | Detailkaart toonde eerder een losse "Apparaten"-sectie (naam+type) die dubbel was met de apparaatkaarten direct eronder. | Verwijderd (ronde 11). |
| 2 | Detailkaart's "Sensoren"-sectie toonde geen echte data, alleen "n.v.t.". | Vervangen door echte per-sensor-data via `_sensorRows`/`_detailSensorSummary` (ronde 11). |
| 3 | `room.demand_percent` werd zowel voor "heeft de ruimte warmtevraag" als voor "verwarmt de CV nu" gebruikt - het tweede is fout gebleken (zie regel 12.3). | Gefixt met een eigen, correct backend-veld (ronde 12, `f465f52`). |
| 4 | Instellingenvelden (House-prioriteit, Buitentemperatuur) gebruikten dezelfde grid-klasse als brede content-blokken, waardoor een los veld/getal aan de verre rechterkant van een brede kolom belandde. | Eigen, compactere grids toegevoegd (`.prio-grid`, `.wfield`-breedteregels, ronde 12). |
| 5 | Statuswaarden-rijen (`.detail-row`) gebruikten flex+space-between, dus de waarde-positie hing af van de labeltekstlengte - geen echte dubbeling, wel een inconsistente uitlijning tussen rijen van verschillende lengte. | Vast tweekoloms-grid (ronde 12). |
| 6 | Twee vergelijkbare "wissen"-acties (Leren/Kalibratie) bestonden als backend-call maar waren vanuit dit paneel nergens aan te roepen - een dode verwijzing ("Resetten in Optimalisatie...") zonder bijbehorende knop. | Aangesloten met bevestiging in het paneel (ronde 12). |
| 7 | Eurom-icoon in de Euroms-netwerk-kaart was een bliksem (elektra-symbool in het algemeen) terwijl de rest van het paneel een radiator+hittegolven-icoon voor elektrische kachels gebruikt; alleen de echte meter/aansluiting hoort een bliksem te zijn. | Icoon aangepast naar het radiator-icoon, bliksem blijft alleen bij de echte ELEKTRA-AANSLUITING (ronde 11). |
| 8 | Geen dubbeling gevonden tussen Regelpad (Stap B-samenvatting) en Sensoren/Leren - elk toont andere, niet-overlappende velden. | Geen actie nodig. |
| 9 | Geen dubbeling gevonden tussen de huiskop-statusbalk (CV%/Euroms/Buiten/Kamers op doel/Verwarmt nu) en de Huis-netwerk-kaart - de kop is een samenvatting, de kaart het volledige schema; overlap is bedoeld (samenvatting + detail), niet een fout-dubbeling. | Geen actie nodig. |

## Deel 2: toetsing tegen de ontwerpregels (richtlijnen.md §12)

| Regel | Resultaat | Aanpassing + reden |
|---|---|---|
| 12.1 Totaalkader + kader-in-kader | Voldoet. Ruimtepagina en beide Huis-subpagina's (Overzicht, Instellingen) zitten in `.detail-frame`; elk onderdeel eronder in een eigen `.card`. Live geverifieerd op 1530×940 en 375px deze ronde. | Geen. |
| 12.1 Knoppenrijen die een weergave/stand kiezen krijgen een kader | Afweek eerder (Huis Overzicht/Instellingen ongekaderd) - gecorrigeerd deze ronde (`.card.blocks-frame`, zelfde klasse als de panelen-schakelrij). | UI aangepast: de regel zelf (12.1) is de bedoeling van de gebruiker (expliciet zo gevraagd, met Bediening's segment als voorbeeld); de UI is daarnaar aangepast, niet de regel. |
| 12.2 Koptitelstijl (wit + lijn) | Voldoet overal waar een `<h3>`/kopregel voorkomt (gedeelde CSS-regel, geen per-plek uitzondering gevonden). | Geen. |
| 12.3 Kleurregel CV=rood/elektra=amber | Voldeed niet voor de ruimte-vlam/ring (zie Deel 1 #3) - gefixt. Overige plekken (Euroms-netwerk-icoon, grafieklijn, kraankaart-demand%) voldeden al sinds ronde 11. | UI aangepast (bug), regel ongewijzigd. |
| 12.4 Knopstijl/kleurlogica | Voldoet voor de knoppen die nu bestaan (Thermostaat Uit/Automatisch, Doorleren Aan/Uit-bevriezen, Handmatige stand, panelen-tabs, Overzicht/Instellingen, reset-knoppen) - live gecontroleerd (klik op "Uit" → amber, "Aan" → groen). | Geen bestaande knop week af. **Opmerking, geen regel-wijziging**: "Pauze/Gasten"-achtige acties en een "Opslaan"-knop bestaan nog niet in dit paneel - de regel beschrijft ze alvast voor later (zie vraag 1). |
| 12.5 Iconen per apparaattype | Voldoet (radiator=elektra, vlam=CV, kraankaart-demand%-balk, ronde 11). | Geen. |
| 12.6 Label/waarde-raster, 2 kolommen | Voldeed niet (zie Deel 1 #4, #5) - gefixt deze ronde. | UI aangepast (bug), regel ongewijzigd. |
| 12.7 Inputs passen in hun kolom | Voldeed niet voor de Buitensensor-dropdown (stak buiten het kader) - gefixt deze ronde, live bevestigd op 1530×940 en 375px. | UI aangepast (bug), regel ongewijzigd. |
| 12.8 Eén bewerkplek per instelling | Voldoet: House-priority alleen op Huis-tab, Room-priority alleen bij Instellingen per apparaat, "Algemeen"-blok sluit beide expliciet uit (zie code-commentaar bij `_houseSettingsPage`). | Geen. |
| 12.9 Geen verzonnen data | Voldoet: Detailkaart's Sensoren-sectie toont alleen wat de backend geeft; ontbrekende cijfers ("verwarmingstijd vandaag" e.d.) staan expliciet als open punt in `ui-status.md`, niet ingevuld met iets verzonnens. | Geen. |
| 12.10 Compacte kaarten, geen lege ruimte | Voldeed niet voor de hoofdkaart (vaste 320px-hoogte, leftover-CSS) - gefixt deze ronde. Overige kaarten (Huis-netwerk, apparaatkaarten, panelen) niet vastgelopen op dezelfde bug gevonden bij steekproef. | UI aangepast (bug), regel ongewijzigd. **Niet uitputtend elke kaart apart opnieuw gemeten** - zie beperking hieronder. |
| 12.11 Controle 1530/1280/375, NL/EN | Grotendeels voldaan: elke ronde deze sessie is op 1530×940 en 375px gecontroleerd; 1280×800 is in eerdere rondes (vóór deze sessie) gecontroleerd maar niet opnieuw voor elke losse fix van vandaag. EN-vertalingen zijn bij elke nieuwe/gewijzigde NL-tekst toegevoegd (geen ontbrekende sleutel bekend). | Geen regel/UI-wijziging; zie beperking hieronder. |

### Beperking van deze toetsing (eerlijk gezegd, i.p.v. oneindig doorgaan)
Deze toetsing is gedaan door de bevindingen en live-controles van deze en eerdere
rondes samen te leggen naast elke regel, niet door nu alsnog elke losse pagina op
alle drie breedtes nog eens helemaal opnieuw te doorlopen (12.1 t/m 12.10 zijn deze
ronde al wél stuk voor stuk live gecontroleerd op 1530×940 en 375px, als onderdeel
van het bouwen van de fix). Wat hier concreet niet is herhaald: een losse
1280×800-controle van elke individuele regel vandaag (wel van eerdere rondes), en een
even grondige doorloop van elke device-kaart op "geen lege ruimte" als bij de
hoofdkaart-bug zelf. Dat is een bewuste afweging gezien de omvang van deze ronde, niet
een vergeten stap - zie het eindrapport.

## Genummerde vragen voor de eigenaar

1. **Kleur voor toekomstige Pauze/Gasten/Vakantie-achtige knoppen en een
   "Opslaan"-knop**: deze knoppen bestaan nog niet in het dev-paneel (instellingen
   slaan nu direct op bij wijziging, er is geen apart modus-systeem met "Pauze" o.i.d.).
   De kleurregel (12.4) legt vast wat ze *zouden* moeten krijgen als ze er komen
   (amber voor pauzeren, blauw voor Opslaan). **Aanbeveling**: regel laten staan zoals
   hij nu is geformuleerd (hij dekt de bedoeling al), er nu geen UI voor bouwen zonder
   dat de functie zelf er is - anders bouwen we knoppen die niets doen.
2. **Fase 5 (module-opsplitsing van `vcc-panel.js` zelf)**: blijft losstaand, nog niet
   gestart, zoals al in CLAUDE.md staat. **Aanbeveling**: niet meenemen in de fase
   4e-oplevering; eigen, voorzichtige ronde zoals eerder afgesproken.
3. **Ontbrekende backend-cijfers** ("verwarmingstijd vandaag", "vraagt warmte sinds",
   stookseizoen-tellers): vergen nieuwe velden in `panel_data.py` (en mogelijk een
   nieuwe opslagplek voor cumulatieve tellers) voordat de UI ze kan tonen.
   **Aanbeveling**: apart oppakken als een kleine backend-uitbreiding zodra er behoefte
   aan is, niet als onderdeel van deze UI-herontwerpronde.
