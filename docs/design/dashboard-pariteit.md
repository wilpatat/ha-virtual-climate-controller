# Pariteitsinventaris: bestaand paneel (`vcc-panel.js`) vs. dev-paneel (`vcc-panel-dev.js`)

Alleen-lezen inventarisatie (2026-12-15), op verzoek: het einddoel is het oude paneel volledig
te vervangen door het nieuwe, met alle bestaande opties erin en niets weggehaald (zie
[dashboard-richtlijnen.md](../dashboard-richtlijnen.md) punt 10). Deze tabel zet elk onderdeel van
het oude paneel naast de status in het dev-paneel, zodat duidelijk is wat er nog moet gebeuren
voor de cutover. Geen persoonlijke data of namen; alles hieronder is code-structuur.

## Huisbrede instellingen: waar ze nu staan

**Opgelost (2026-12-16): een eigen "Huis"-tab** (naast Ruimtes en Huis-overzicht) brengt deze
drie samen - `_houseSettingsPage()` in `vcc-panel-dev.js`:

| Instelling | Nu in oud paneel | Nu in dev-paneel |
|---|---|---|
| Buitentemperatuur-bron (weerstation + sensor, huisniveau) | `panel/house` / `panel/set_house`, getoond onderaan de **Sensoren**-tab van elke kachel (`_houseOutdoorBlock`), als fallback naast elke kachel zijn eigen bron | Op de **Huis**-tab (verplaatst van bovenaan Ruimtes, waar die los van een ruimte of apparaat stond) |
| `house_priority` (prioriteit tussen ruimtes voor de CV-ketel) | Per kachel instelbaar bij **Instellingen** (algemene instellingen-sectie, `g`-scope) | Overzichtstabel op de **Huis**-tab (één rij per ruimte); blijft ook instelbaar per ruimte in het basisinfo-blok |
| Gedeelde instellingen die voor alle kachels gelden (`_scope("g")`: o.a. harde grens, manual_expiry) | **Instellingen**-tab, sectie "Algemeen: geldt voor alle kachels" | Op de **Huis**-tab, inclusief de "verschilt per kachel"-badge |

Dit staat naast het CV-netwerk-overzicht (Huis-overzicht-tab) en de ketel-kaart die daar al
stond - bewust een aparte tab, niet samengevoegd, omdat die ene over het CV-netwerk/de
warmtevraag gaat en deze over instellingen.

## Legenda
- ✅ **Volledig** - zelfde functionaliteit, met echte data.
- 🟡 **Beperkt** - een bewust kleinere eerste versie, met akkoord (zie CLAUDE.md/commits), of een deel van het origineel.
- ❌ **Ontbreekt** - nog nergens in het dev-paneel.
- 🔁 **Anders opgelost** - geen gat, maar een eerder goedgekeurde andere aanpak (fase 0-4 beslissingen), niet 1-op-1 vergelijkbaar.

## Navigatie en structuur

| Onderdeel (oud paneel) | Status dev-paneel | Toelichting |
|---|---|---|
| Ruimtebalk bovenaan (`_roomBar`): naam, gem. kamertemperatuur → doel, stand-icoon (vlam/sneeuw/maan), aantal kachels, waarschuwingsmarkering, sticky | 🔁 Anders opgelost | Dev-paneel heeft een ruimtelijst in de linkerkolom (naam + per-verdieping groepering) i.p.v. een horizontale balk met temperatuur/stand/waarschuwing per ruimte-knop. Fase 1/3-beslissing, niet opnieuw ter discussie gezet deze ronde. |
| Vaste tabbladen (Overzicht/Regelpad/Optimalisatie/Sensoren/Instellingen/SHC-koppeling) | 🔁 Anders opgelost | Dev-paneel (bijgesteld 2026-12-16, elfde ronde): een hoofdkaart (naam/werkwijze-badge/vlam+elektra-icoon, grote wijzerplaat die bij een klik de echte thermostaat opent, Nu/Verwacht-komend-uur), daarna een altijd-zichtbare, 2-koloms Detailkaart (Temperaturen/Verwarming/Leren/Sensoren - het losse "Apparaten"-blokje is sinds de elfde ronde verwijderd, dubbelop met de apparaatkaarten direct eronder), daarna een eigen "Apparaten"-kader met de apparaatkaarten (zelf klikbaar naar hun eigen thermostaat) en een knoppenrij Bediening/Regelpad/Grafieken/Optimalisatie/Sensoren/Instellingen die elk een paneel aan/uit zet. Sinds de elfde ronde zitten hoofdkaart+detailkaart+apparaten+knoppenrij/panelen samen in één totaalkader (net als `.nav-frame` om de ruimtekaartjes), en staat elk apparaat binnen Bediening/Regelpad/Sensoren op volle breedte onder elkaar (met de inhoud zelf in 2 kolommen) i.p.v. naast elkaar - alleen Grafieken houdt apparaten naast elkaar (`.device-cols`), dat bleef op uitdrukkelijk verzoek zo ("Grafieken indeling is top"). Grafieken staat achter een eigen knop en toont een ruimte-brede grafiek (kamertemperatuur+doel) + per apparaat ook periode-knoppen (6u/12u/hele periode). Optimalisatie toont het gedeelde Learner-cijfer (de ruimte heeft er maar één, zie `room.py`) één keer per ruimte. Sensoren (zowel het paneel als de Detailkaart-samenvatting) toont sinds de elfde ronde echte per-sensor meetwaarden (naam/waarde/correctie/telt mee/status + de kamertemperatuur die VCC eruit afleidt) i.p.v. alleen "Beschikbaar/Niet beschikbaar". Geen eigen "Overzicht"-tab - de basisinfo staat altijd zichtbaar in de hoofdkaart/Detailkaart. **SHC-koppeling ontbreekt volledig** (zie onder). |
| Huis-overzicht / CV-netwerk (ketel, hoofdleiding, per-verdieping) | ✅ Volledig (eigen toevoeging) | Bestaat niet in het oude paneel als zodanig; dev-paneel's eigen `_houseNetwork` (fase 2), met geteste leiding-logica (`vcc-pipes.js`). |
| Ruimteplaatje (`_roomView`/`_sceneSvg`): kachels+golfjes, te warm gemeten, kamer geschat, doel, buiten, warmteverlies-pijlen | 🔁 Anders opgelost | Dev-paneel toont per apparaat een compacte vierkante kaart (fase 4) i.p.v. één doorsnede-plaatje van de ruimte met alle apparaten samen. Minder visueel, maar wel met echte data (stand, doel, levert%, prioriteit). |
| CV-overzicht-sectie op het Overzicht-tab (`_cvOverviewSection`, vraag nu → over 1 uur, aandeel) | 🟡 Beperkt | Regelpad-blok toont "Vraag nu"/"Verwachte vraag"/"Aandeel" per ruimte (Stap B), geen "→ over 1 uur"-pijl-weergave. |

## Overzicht-tab (bediening, nu/waarom, grafiek)

| Onderdeel | Status | Toelichting |
|---|---|---|
| "In gewone taal"-verhaal (`_story`) | 🟡 Beperkt | Nu op de 5 blokken van het dev-paneel (net toegevoegd), niet met de in/uitklap-knop die het oude paneel heeft. |
| Bedieningsblok: thermostaat uit/automatisch, regelmodus-knoppen (VCC-automatisch/Leren/Handmatig/…), handmatige-standknoppen, Doorleren-toggle | ✅ Volledig | Toegevoegd (2026-12-15): een "Bediening"-blok per apparaat, tekst en opties letterlijk geport uit vcc-panel.js's MODE_NAMES/MODE_WHO/MODE_HELP/MANUAL_POWERS. |
| Kernkaarten Nu (kamertemperatuur, doel, bandadvies, lerend advies, gevraagd vermogen + ingrijpfactor-schuif, stand, kalibratie-kaart) | 🟡 Beperkt | Regelpad/Optimalisatie-blokken tonen delen hiervan (vraag/stand/laatste keuze, leerstatus/kp/ki), maar niet de bandadvies/lerend-advies-kaarten naast elkaar, geen ingrijpfactor-schuifregelaar, geen kalibratie-voortgangskaart (x/3 standen gekalibreerd). |
| "Waarom"-blok (status, laatste actie, terugmelding kachel) | 🟡 Beperkt | "Laatste keuze" in Regelpad-blok toont ruwe/Engelse status-/reason-tekst (gemeld als los punt bij Stap B), geen `statusText()`-vertaaltabel, geen apart "Waarom"-blok met badges. |
| Temperatuur-en-standgrafiek met bereikknoppen/zoom/pan/legenda (`_chart`, zie richtlijn 4) | ✅ Volledig | Toegevoegd (2026-12-15): letterlijke port van renderTimeChart/renderNav/_zoomBar, per apparaat onafhankelijk te zoomen, met legenda-aan/uit en hover-tooltip. De "verwacht-en-gedaan"-grafiek (met voorspellingen en gevraagd/geleverd vermogen) is een apart, nog niet gebouwd stuk - zie de toelichting bij `_expectedChart` verderop. |

## Regelpad-tab

**Bewust vervallen (besluit eigenaar 2026-12-15): de Regelpad-historie met de uitklapsecties
(laag-voor-laag rekenpad en de beslissingen-tijdlijn) wordt niet overgenomen. De Stap B-
samenvatting (gevraagd%/stand + laatste keuze) blijft dé Regelpad-weergave van het dev-paneel.
Grafieken en geleerde data blijven wel behouden, zie [dashboard-richtlijnen.md](../dashboard-richtlijnen.md)
punt 10.**

| Onderdeel | Status | Toelichting |
|---|---|---|
| "In gewone taal"-verhaal | 🟡 Beperkt | Toegevoegd, geen in/uitklap. |
| Rekenpad nu (`_calcView`, expandeerbare laag-blokken meten/beslissen/mengen/uitvoeren/effect, formule-popovers) | 🗑️ Bewust vervallen (besluit eigenaar 2026-12-15) | De Stap B-samenvatting (gevraagd%/stand) blijft de Regelpad-weergave in plaats van de laag-voor-laag uitklapbare weergave met formules. |
| Verwacht-en-gedaan-grafiek (`_expectedChart`) | ✅ Volledig | Toegevoegd (2026-12-16): per apparaat onder de Regelpad-overzichtgrafiek, eigen zoom/pan, kamer vs. voorspelling/zonder-ingreep (`panel/forecasts`) en gevraagd vs. geleverd vermogen (`panel/path`, alleen de cijferreeks). |
| Beslissingen-tijdlijn: filters (chips per soort), "meer tonen"-paginering, per-beslissing uitklap met `_calcView`, vastzetten | 🗑️ Bewust vervallen (besluit eigenaar 2026-12-15) | Alleen "laatste keuze" als één regel blijft; geen tijdlijn, filters of geschiedenis van eerdere beslissingen. |
| Regelpad van de hele ruimte (`_roomPathRow`, bij >1 kachel) | ✅ Volledig | Toegevoegd (2026-12-17): `_ensureRoomPath()`/`_roomPathRow()`, zelfde idee als vcc-panel.js - per apparaat de laatste 20 panel/path-records opgehaald, samengevoegd en op tijd gesorteerd, boven de bestaande per-apparaat Regelpad-samenvatting. Live getest (Bijkeuken: 2 apparaten). |
| Regelpad-export (JSON-download voor diagnose) | ✅ Volledig (al aanwezig, tabel was niet bijgewerkt) | Knop "Regelpad exporteren" + `_exportRegelpad()` (`vcc-panel-dev.js`, toegevoegd 2026-12-15, zelfde functie als de rij hieronder bij Instellingen-tab); deze rij liep nog op de oude ❌-status. |

## Optimalisatie-tab (Leren)

| Onderdeel | Status | Toelichting |
|---|---|---|
| "In gewone taal"-verhaal | 🟡 Beperkt | Toegevoegd, geen in/uitklap. |
| Leerstatus-kaarten (laatste reden, meting-naast-schatting, voorspelfout na een uur) | 🟡 Beperkt | Alleen "X bruikbare periodes geleerd · reden · stuurt mee/kijkt mee" als tekst, geen aparte kaarten, geen voorspelfout-na-een-uur. |
| Warmte-nodig-grafiek (`_lossChart`, vaste legenda, assen) | ✅ Volledig | Toegevoegd (2026-12-15): letterlijke port, zelfde assen/stippen/"nu"-lijn, vaste breedte i.p.v. volle-tab-breedte. |
| Verliesgetal-tabel per buitentemperatuurband | ✅ Volledig | Geport met echte learner-data (Stap E). |
| "Wat zou ingrijpfactor X doen"-tabel | ❌ Ontbreekt | Met akkoord bewust uitgesteld (Stap E). |
| Kachelmodel: leadcards, cijfers-per-stand-tabel (vermogen, te warm gemeten ingesteld/nagemeten/gebruikt) | 🟡 Beperkt | Kp/ki staan er (niet in het oude paneel als zodanig - dat zijn onze eigen regelparameters, niet 1-op-1 dezelfde cijfers als "te warm gemeten per stand"); de cijfers-per-stand-tabel zelf (vermogen/lead ingesteld/nagemeten/gebruikt) ontbreekt. |
| Overgeslagen periodes-tabel | ✅ Volledig | Toegevoegd (2026-12-17): `_skippedTable()`, per reden waarom een periode niet meetelde, aflopend op aantal - inclusief de 2 REASONS-vertalingen die nog ontbraken. Live getest (Bijkeuken: "VCC kiest de stand niet - 4x"). |
| Geleerde waarden wissen (knop + bevestiging) | ✅ Volledig (al aanwezig, tabel was niet bijgewerkt) | "Geleerde waarden wissen"/"Kalibratie wissen" met klik-nogmaals-bevestiging, aangesloten op `panel/reset_learning`/`panel/reset_calibration` (ronde 12, zie `ui-status.md`); deze rij liep nog op de oude ❌-status. |

## Sensoren-tab

| Onderdeel | Status | Toelichting |
|---|---|---|
| "In gewone taal"-verhaal | 🟡 Beperkt | Toegevoegd, geen in/uitklap. |
| Kamersensoren-tabel (waarde, correctie, gecorrigeerd, telt mee, gewicht, aandeel, status) | 🟡 Beperkt | Dev-paneel toont waarde/correctie/telt mee/status (Stap C), geen gewicht-kolom, geen "aandeel"-percentage. |
| Sensor toevoegen/verwijderen, gewicht en correctie bewerken | ❌ Ontbreekt | Stap C is bewust alleen-lezen; bewerken was al als latere stap genoemd (niet in A-G). |
| Buitentemperatuur-bron (weerbron/buitensensor) per kachel + huisinstelling-fallback | 🟡 Beperkt | Nu op huisniveau op de **Huis**-tab in plaats van per kachel (Stap F, verplaatst 2026-12-16) - dat is juist de gewenste richting (zie boven), maar betekent dat dit niet meer per-kachel instelbaar is zoals het oude paneel dat toestaat. |
| Waarschuwingen (`_warnText`, 6 soorten) | 🟡 Beperkt | 4 van de 6 teksten geport (Stap C): `room_sensor_unavailable`, `sensor_shared`, `reads_too_warm_often`, `safety_net_active`. Ontbrekend: de 2 overige codes uit `warnText()`/`_warnText()` in het oude paneel (zie vcc-panel.js regel ~1064-1077, 2923-2925 - niet opnieuw opgezocht deze ronde, dit is een letterlijk punt om na te lopen). |
| "Integratie-instellingen openen"-knop | ✅ Volledig | Toegevoegd (2026-12-17) aan de Sensoren-tab, admin-only - zelfde SPA-navigatie (`history.pushState` + `location-changed`) als vcc-panel.js, één knop per ruimte i.p.v. per apparaat (de URL is niet entry-specifiek). Live getest: landt op de integratiepagina. |

## Instellingen-tab (oud: "Meer")

| Onderdeel | Status | Toelichting |
|---|---|---|
| Algemene instellingen (gedeeld over alle kachels, `_scope("g")`) | ✅ Volledig | Toegevoegd (2026-12-16): op de **Huis**-tab, schrijft naar elke kachel tegelijk (`_setGeneralValue`, letterlijke port van `_saveGeneral`). |
| Per-kachel instellingen: volledige lijst (`SETTING_GROUPS`, gegroepeerd, met omschrijving en min/max/eenheid per veld) | ✅ Volledig | Toegevoegd (2026-12-15): elk veld uit `panel/settings` (number.SPECS), met Nederlandse naam/omschrijving (NAME_NL/DESC_NL, letterlijke port van vcc-panel.js's SPEC_NAMES/SPEC_DESC_NL) en min/max/eenheid. Niet gegroepeerd per `SETTING_GROUPS`-indeling (dat is cosmetisch, geen gat in de gegevens). |
| Instellingen-wizard (`_wizard`, eerste-configuratiestap) | ❌ Ontbreekt | Lagere prioriteit (gaat over het onboarden van een nieuwe kachel, niet het dagelijks bijstellen). |
| "Verschilt per kachel"-melding bij gedeelde instellingen | ✅ Volledig | Toegevoegd (2026-12-16) samen met de "g"-scope hierboven, op de **Huis**-tab. |
| Export: Regelpad-export (JSON) | ✅ Volledig | Toegevoegd (2026-12-15): per apparaat, zonder de bewust vervallen beslissingen-tijdlijn (zie Regelpad-tab hierboven). |
| Export/import: instellingen-backup (`panel/export_settings`/`import_settings`) | ✅ Volledig | Toegevoegd (2026-12-15): "Backup downloaden"/"Backup herstellen" per apparaat, dezelfde websocket-commando's als het oude paneel. |

## SHC-koppeling-tab

**Bewust vervallen (besluit eigenaar 2026-12-15): geen meerwaarde, wordt niet overgenomen in het
dev-paneel. Zie ook [dashboard-richtlijnen.md](../dashboard-richtlijnen.md) punt 10.**

| Onderdeel | Status | Toelichting |
|---|---|---|
| Hele tab (SHC-detectie, wie stuurt de thermostaat, entiteiten-tabel, wijzigingen-log, service-calls-log) | 🗑️ Bewust vervallen (besluit eigenaar 2026-12-15) | Was de grootste ontbrekende tab; met dit besluit geen openstaand punt meer. |

## Overig (niet tab-gebonden)

| Onderdeel | Status | Toelichting |
|---|---|---|
| Taal (NL bron, EN-vertaling via `t()`/`T()`, controlescript op ontbrekende sleutels) | ✅ Volledig (2026-12-16) | Letterlijke port van vcc-panel.js's t()/T()-systeem; alle statische tekst in het dev-paneel (incl. beide grafieken, Instellingen, de Huis-pagina) loopt erdoor, met een eigen `const EN = {...}`. Handmatig geverifieerd in de lokale test-HA met de taal op Engels. Geen apart controlescript op ontbrekende sleutels (dat heeft het oude paneel ook niet) - nog een losse, kleine vervolgstap als dat ooit gewenst is. |
| Kleuren via CSS-variabelen, donker thema | ✅ Volledig | Kleurenlogica (bijgesteld 2026-12-16, elfde ronde): rood (`--error-color`) = CV/vlam, amber `#e0a800`/`--vcc-eurom` = elektrisch/Eurom (apparaatkaart-golfjes, Huis-netwerk-icoon, grafieklijn "Kachelmeting" - alleen de echte elektra-aansluiting/-leiding houdt het bliksem-icoon), `--vcc-room` = kamertemperatuur in grafieken, `--vcc-target` = doeltemperatuur, cyaan (`--primary-color`) = UI-accent. Sinds de elfde ronde bewust fellere/levendigere waarden voor `--vcc-room`/`--vcc-eurom`/`--vcc-target` (op uitdrukkelijk verzoek "kleuren wat levendiger zoals SHC") - dit laat de eerdere richtlijn-6-pariteit met `vcc-panel.js`'s eigen kleuren voor dit nieuwe ontwerp bewust los; `vcc-panel.js` blijft ongewijzigd als backup. De STAGE_FILL/STAGE_LEGEND-standkleuren (blauw/amber/rood) zijn een gedeelde vraag-intensiteitsschaal (low/medium/high), geen apparaat-identiteitskleur, en bewust niet meegenomen in deze herkleuring. Knoppen (`.chip`/`.btn-pill`/`.block-btn`) kregen een kleur-getinte rand, hover-tint en een gloed op de actieve staat i.p.v. plat grijs/cyaan - de eerder gemelde "zwart/grijs/wit"-indruk kwam voor een deel ook van ongestylede `.chip`-knoppen uit een eerdere ronde (toen al gefixt). |
| Elektra-icoon naast de vlam ("verwarmt nu": CV vs. elektrische kachel) | ✅ Volledig (eigen toevoeging, 2026-12-16) | Eigen SVG (`ICONS_SM.elecHeat`, vereenvoudigd paneelradiatortje met warmtegolfjes), zelfde lijnstijl/grootte als de vlam, kleur `#e0a800`. Getoond naast de vlam in het Huis-overzicht, de linkermenu-ruimtekaarten en de ruimte-hoofdkaart, zodra een stage/Eurom-apparaat in die ruimte `output_percent > 0` heeft. De huiskop bleek al een los "elektra aan"-icoon te hebben (`ICONS_SM.elecMeter`, een bliksempje) - vervangen door hetzelfde radiator-icoon voor consistentie (verwijderd als eigen icoon, niet meer gebruikt). Live geverifieerd met een Eurom-apparaat (`Handmatige stand: High` + thermostaat aan) dat echt 100% leverde: icoon verschijnt naast de vlam op alle drie plekken, kleur amber, verdwijnt weer zodra het apparaat terug naar uit staat. Testopstelling na afloop teruggezet naar de oorspronkelijke stand (Thermostaat Uit, Handmatige stand Automatisch). |
| Toegankelijkheid: aanwijzen/tikken/focus op plaatje-onderdelen, `prefers-reduced-motion`, `aria-label` per plaatje | ❌ Ontbreekt | Geldt voor het ruimteplaatje, dat zelf al "anders opgelost" is (zie boven); de apparaatkaarten van het dev-paneel hebben geen eigen focus-detail-popover. |

## Samenvatting

- **Totaal geïnventariseerde items**: 40 (de aparte huisinstellingen-tabel bovenaan niet meegeteld, dat is een samenvatting, geen los pariteitsitem).
- ✅ **Volledig**: 18 (Huis-overzicht/CV-netwerk als eigen toevoeging, de verliesgetal-tabel én -grafiek in Optimalisatie, de interactieve Regelpad-grafiek en de verwacht-en-gedaan-grafiek, kleuren/donker-thema, het Bedieningsblok, de volledige instellingenlijst, Regelpad-export (bij Instellingen én Regelpad-tab - beide rijen bleken al gebouwd), de instellingen-backup, de gedeelde "algemeen"-instellingen en de "verschilt per kachel"-melding - de laatste twee nu op de nieuwe Huis-tab -, de Taal (NL/EN), "Geleerde waarden wissen" (al aangesloten sinds ronde 12, de tabelrij liep nog achter), en sinds de cutover-ronde (2026-12-17): Regelpad van de hele ruimte bij >1 kachel, de Overgeslagen-periodes-tabel, en de "Integratie-instellingen openen"-knop.
- 🟡 **Beperkt**: 12.
- ❌ **Ontbreekt**: 4.
- 🔁 **Anders opgelost** (geen gat, eerdere designbeslissing): 3.
- 🗑️ **Bewust vervallen** (besluit eigenaar 2026-12-15, zie [dashboard-richtlijnen.md](../dashboard-richtlijnen.md) punt 10): 3 - de hele SHC-koppeling-tab, en binnen Regelpad de uitklapbare "Rekenpad nu"-laagweergave en de Beslissingen-tijdlijn. Grafieken en geleerde data blijven uitdrukkelijk wel behouden.

**Resterende 4 ❌-items, alle bewust uitgesteld of lage prioriteit (geen van alle blokkeert de cutover):**
1. **Instellingen-wizard** - lagere prioriteit, gaat over het onboarden van een nieuwe kachel; op instructie van de eigenaar (2026-12-16) bewust overgeslagen.
2. **"Wat zou ingrijpfactor X doen"-tabel** - bewust uitgesteld (Stap E-besluit).
3. **Sensor toevoegen/verwijderen, gewicht en correctie bewerken** - Stap C was bewust alleen-lezen; latere stap.
4. **Toegankelijkheid van het ruimteplaatje** (aanwijzen/tikken/focus, `prefers-reduced-motion`, `aria-label`) - het ruimteplaatje zelf is al "anders opgelost" (zie boven).

(Het Bedieningsblok, de rest van de per-apparaat-instellingen - volledige lijst, Regelpad-export, instellingen-backup -, beide interactieve grafieken - Regelpad-overzicht met zoom/pan, en verwacht-en-gedaan -, de nieuwe Huis-tab - buitenbron, house_priority-overzicht, gedeelde "algemeen"-instellingen -, de Taal (NL/EN)-pass, "Geleerde waarden wissen", Regelpad van de hele ruimte, de Overgeslagen-periodes-tabel en de "Integratie-instellingen openen"-knop zijn op 2026-12-15/16/17 afgerond, zie hierboven.)
