# Notes for Claude

- **Status beta 0.10.0b10 (2026-12-24)**: the beta bundles the live panel (push updates, only changed
  values redrawn), the health check (gezondheidscheck, read-only with a sensor picker that saves), load
  balancing across electric heaters, and the README split into `docs/user/`. Breaking: entity IDs get
  the `virtual_` prefix (see CHANGELOG). Beta b10 is released (PR #171, merged into `develop`). The
  final 0.10.0 is prepared on `release/0.10.0` (PR to `develop`, then `develop` → `main` with a merge
  commit, as in docs/RELEASING.md). Open point: the two rings of the dial should move independently;
  for now the target dot is drawn on every ring at the same angle (see vcc-colors.js).

- **Status (2026-12-24, avond), lees dit eerst**: #159 (optimalisatie-kaart, V31 variant A), #160 (echo van het eigen setpoint bij kraan en CV-thermostaat), #161 (per apparaat: één regel met de invloed op de ruimte), #162 (CV-netwerk: radiatoren zonder kraan in beeld, V37 eerste deel) en #163 (elektra-netwerk in dezelfde stijl als de CV-weergave) staan in `develop`. Open: #164 (Kraan koppelen: naamveld in de wizard en de actie bij een radiator zonder kraan, V37) en #165 (hotfix: `develop` had drie dubbele import-regels van `vcc-regelpad.js` in `vcc-panel-dev.js`, een SyntaxError waardoor het paneel niet laadde). Les: de node-tests en pytest laden het paneel niet, dus na elke wijziging aan `vcc-panel-dev.js` eerst `node --check` op dat bestand draaien, niet alleen op de pure modules. Volgende: #164 mergen (na #165); dan de end-to-end test van "Kraan koppelen" in de test-HA. De mock-kraan "Mock kraan spaarkamer" staat in de config, maar wordt pas geladen na een herstart van de test-HA door de eigenaar. Daarna de versie-PR voor de volgende beta (`manifest.json` en `VCC_VERSION`), pas als alle feature-PR's van die beta gemerged zijn.
- **Status (2026-12-24), ronde 2 van het VCC-paneel (bouwplan V32, V34, V39)**: drie PR's naar
  `develop`, elk op de vorige gestapeld: #150 (Regelpad in twee lagen, V32), #151 (kachelkaart
  Elektrische verwarming op Huis, V34, `power_high_watts` in de paneeldata) en #152 (radiator met
  kraan erover en warmtebeeld, V39, `heatColor` in `vcc-colors.js`). Nog niet gemerged; mergen
  doet de eigenaar, in de volgorde #150, #151, #152. Nieuwe pure modules met node-tests:
  `frontend/vcc-regelpad.js` en `frontend/vcc-electric.js`. Gebouwd op `develop` zonder #148 en
  #149 (die staan nog open): bij het mergen kan `vcc-panel-dev.js` op het Regelpad en het
  ruimte-detail conflicteren. Volgende: ronde 3 (Optimalisatie-kaart, eerst een ontwerp; V31,
  V33, V35, V37), en de radiator zonder kraan (V37) die het icoon met `valve = false` al kan tekenen.
- **Status (2026-12-23, avond), lees dit eerst**: de lijst "Te doen" uit het bouwplan is gebouwd,
  elk punt een PR naar `develop`: #127 (P1-wachttijd 20 s; de trage correctie staat stil tijdens
  een blokkade door de vermogensgrens, `tests/test_power_block_release.py`), #128 (doelstip op
  elke ring; wizard meldt als de kachels samen boven het ruimtemaximum komen), #129 (kachel-
  entiteiten weg bij kraan/CV-thermostaat, ook uit het register), #130 (buitenbron alleen van het
  huis; `adopt_device_outdoor` migreert), #131 (`room_settings.py`: ingrijpfactor, werkwijze,
  Doorleren, House-prioriteit, ruimtemaximum en kamersensoren zijn een waarde per ruimte - per
  apparaat bewaard maar altijd gelijk gehouden, eerste lid wint, met melding; zie bouwplan V24),
  #132 (detailvenster bij een klik op Huis). Samen botsen ze alleen in CHANGELOG.md en een
  importregel in `__init__.py`: na elke merge oplossen. Volgende: Mushroom 5.5.0 in de test-HA
  (download eerst melden; issue #112), dan de test in de eigen HA met de beta, dan 0.10.0.
- **Status (2026-12-24, beta 0.10.0b8)**: alle feature-PR's van ronde 1 en 2 staan in `develop`: #147 (SAT-knop, tapwaterdebiet, Eurom-icoon, wizard-keten), #148 (opslaan per kaart en adres per pagina), #149 (zoeken in sensorkeuzes via de kiezer van HA), #150 (Regelpad in twee lagen), #151 (kachelkaart Elektrische verwarming, elektra-meter naar het huisvermogen), #152 (radiator met kraan en warmtebeeld), #153 (gasmaximum-veld opslaan). Dit is de beta om te testen in de eigen HA; de ruimte-thermostaat en ronde 3 zitten er niet in.
- **Status (2026-12-23, ronde 1 deel 2)**: opslaan per kaart (V29) en het adres per pagina in de hash (V30) staan op claude/opslaan-plek: een wijziging is eerst "niet opgeslagen", wegnavigeren vraagt Opslaan/Negeren/Annuleren, F5 en de terugknop zetten de plek terug. Chips en knoppen slaan nog direct op (bewust). Zie vcc-address.js.
- **Status (2026-12-23), lees dit eerst**: bouwplan "VCC UI-ontwerp (fase 4e): gefaseerd
  bouwplan" (Claude artifact van de eigenaar) is gebouwd tot en met stap 6d, en alles is gemerged
  naar `develop` (#121 leren + regelpad, #123 vermogensgrens met P1 in `core/house_load.py`, #122
  wizard, systeembackup, stap 6c en 6d). `frontend/vcc-colors.js` is de enige plek voor kleuren -
  nooit een losse kleurcode in het paneel; paars = stroom. Beta: `v0.10.0b1` is per ongeluk
  gemaakt vóór #122 en is onvolledig; 0.10.0b2 (vanaf develop, alles erin) volgde, en
  0.10.0b3 (met #127-#135: ruimte-instellingen op de ruimte, V26, herstartmelding) volgde.
  b3 niet gebruiken: de update vanaf b2 kon de huis-instelling leegmaken (#139) en een kraan op
  1-op-1 liet het ruimtedoel weglopen (#138). 0.10.0b4 (met #137-#139) volgde; 0.10.0b5
  (plus V27, #141: een doel met de hand op een apparaat geldt alleen voor dat apparaat) volgde;
  0.10.0b6 (plus #143: het ruimtedoel blijft na een herstart bewaard) volgde; 0.10.0b7 (plus #145: het CV-netwerk en de ketel komen van het huis, alleen CV-ruimtes) is de beta om te testen. Les: een versie-PR pas openen of laten mergen als alle feature-PR's van die beta binnen
  zijn - de Release-workflow maakt de release bij de merge van de versie, niet later. Open punten
  en vragen (V11 en verder) staan in het bouwplan; daarna de test in de eigen HA, dan 0.10.0 naar
  `main`. `tests/test_js_modules.py` laat CI ook de JS-tests draaien.
  Ruimte-instellingen (V23-V25, PR #131): ingrijpfactor, werkwijze, Doorleren, House-prioriteit,
  ruimte-maximum en kamersensoren bewaart de backend één keer per ruimte
  (`room.py` + `room_settings.py`, store `virtual_climate_controller_room_<area>_settings`; een
  apparaat zonder ruimte is een ruimte van één, in zijn eigen store). Nooit een kopie per apparaat
  en nooit het paneel als opslag: lezen via `ctrl.room_settings`/`ctrl.setting()`, schrijven via
  `ctrl.set_room_setting()` (WS `panel/set_room_setting`, actie `set_room_setting`).
  `_sync_rooms` loopt onder een lock en neemt alleen gestarte apparaten op (live gevonden race).
  V26: werkwijze (lerend/band) en Doorleren staan op de kaart Ruimte-instellingen; de
  apparaatkaart zegt alleen wie de stand kiest (VCC regelt / Eco van de kachel / 1-op-1).
  `VCC_VERSION` bovenin `vcc-panel-dev.js` moet gelijk zijn aan `manifest.json` (test faalt anders);
  bij een verschil met de draaiende backend vraagt het paneel om een herstart.
  V27: een doel met de hand op het apparaat zelf geldt alleen voor dat apparaat
  (`Controller.deviating`, `Room.target`); een nieuw ruimtedoel beëindigt het, hetzelfde doel
  opnieuw (SHC stuurt periodiek) niet.
- **Status (2026-12-15)**: the functional work is done through fase 5 (CV-overzicht), 4c (smart
  allocation within a room) and 4d (one house-wide outdoor temperature, and the CV-ketel divided
  across rooms by priority). A full system review and a check against real measurement data found
  no correctness or safety issues - see the development plan artifact for the write-up and the
  open, non-blocking points (two worth watching as the integration grows: `House.allocate()`
  recomputes fresh every tick with no caching, and `vcc-panel.js` keeps growing - see the plan for
  the full performance note). Fase 6 (OpenTherm/SAT on real hardware) is the one after fase 4e.
- **Echte data van twee huizen, en wat er voor de beta nog moet (2026-12-22)**: vier 0.9.x-backups
  en regelpad-exports (alleen elektrische kachels) nagelopen. Uitkomst, elk in een eigen PR naar
  `develop`: #119 (een ruimte neemt na de update het geleerde van zijn kachel over; de backups
  zelf als geanonimiseerde restore-test), #121 (niet leren als de kamer meer dan 1 C boven het
  doel zit - vorstdoel-uren leerden "geen warmte nodig" en hielden kamers te koud; oude nul-banden
  eenmalig weg, vlag `zero_bands_cleaned`; regelpad-opslag gehalveerd; testdata
  `learning_windows_house_*`), #120 (klikgedrag + README, die door gestapelde PR's niet in
  develop waren geland). Afgesproken met de eigenaar: geen wachtmoment op doelwijzigingen (V10).
  **Voorwaarden voor de beta, nog te bouwen**: een wizard in het paneel voor een nieuwe ruimte of
  kachel (Huis -> "Toevoegen"; standaard / kopie van een kachel / uit een backup, geleerde data
  alleen met een vinkje; korte uitleg, geen lange teksten), export/backup van het hele systeem in
  een keer, en CV-onderdelen verbergen als er geen CV is. Zie het bouwplan-artifact, stap 6a.
- **Alleen meegestuurde bestanden**: buiten de repo en de eigen kladmap opent Claude alleen de
  precieze bestanden die de eigenaar meestuurt - nooit zoeken, globben of mappen doorlopen elders
  op de pc (ook niet in Downloads).
- **OpenTherm/SAT-ontwerp, twee beslissingen bevestigd (2026-12-21)**, vastgelegd in
  [docs/design/cv-ketelsturing-opentherm.md](docs/design/cv-ketelsturing-opentherm.md)
  (Beslissingen 9-10 en "Nog openstaand"): (1) geen verzonnen hoofdruimte - elke echte ruimte
  krijgt straks zijn eigen SAT-Area, VCC bepaalt per ruimte het doel, SAT voegt ze samen tot een
  ketelsetpoint; (2) `house_priority`/`House.allocate()` betekent niet meer "welke ruimte krijgt
  de Eurom" (Euroms staan vast per ruimte), maar wordt de terugschakelvolgorde van Euroms bij
  P1-stroomoverbelasting - nog te bouwen, en vermogensmeting per kachel ontbreekt daar nog voor
  (alleen een percentage-verhouding power_low/power_medium t.o.v. High, geen Watt-veld). Zelfde
  document, nieuwe sectie "Huis-energie": bouwvolgorde-voorkeur van de eigenaar (eerst SAT op
  buisniveau + Eurom-max-vermogen via P1, dan het CV-overzicht uitbreiden met aanvoer/retour +
  tapwater + gasmeter-opsplitsing, dan pas de stroomverdeling). Nog niets van gebouwd.
- **Hardware-beschikbaarheid, lees dit eerst**:
  [docs/design/hardware-beschikbaarheid.md](docs/design/hardware-beschikbaarheid.md) houdt bij
  wat op de eigenaar's echte installatie (OpenTherm Gateway, SAT, P1-meter) al bevestigd
  beschikbaar is - lees dit bij elke sessie die aan OpenTherm/SAT/huis-energie werkt, voor je
  er opnieuw naar vraagt.
- **Fase 4e (definitive UI design) + fase 7 (cutover): done (2026-12-17)**. Was a new, separate dev panel ("VCC (nieuw)",
  `vcc-panel-dev.js` + `vcc-pipes.js`), built step by step on branch
  `claude/vcc-ui-phase0-dev-panel` entirely in the local test Home Assistant - the owner's own HA
  and the existing `vcc-panel.js` are left untouched for now (that panel disappears once the
  cutover happens; it stays as a working backup until then). Up to 2026-12-17 merged into
  `develop` as #111; everything after that went up for review on 2026-12-22 as a follow-up PR
  (the owner said to push). See the Claude Doc "UI-ontwerp VCC-paneel (fase
  4e)" for the full design and the step-by-step plan. Status per step, so this stays current
  instead of needing to be re-derived from git log:
  - ✅ Fase 0 (lege shell) - ✅ Fase 1 (ruimtelijst per verdieping + ruimte-detail)
  - ✅ Fase 2 (Huis-overzicht/CV-netwerk: ketel-kaart, aanvoer/retour-hoofdleiding, inklapbare
    verdiepingen; de leiding-logica zit in een pure, geteste functie, `vcc-pipes.js`)
  - ✅ Fase 3 (ruimte-detail: basisinfo-blok altijd zichtbaar + knoppenrij i.p.v. losse folds)
  - ✅ Fase 4 (apparaatkaarten per backend_kind - stage/setpoint/cv_zone - compact en vierkant,
    hergebruikt de bestaande beeldtaal uit `vcc-panel.js`)
  - ✅ Dashboard-inhoud, Stap A t/m G (2026-12-15): ruimte-brede regelaar (A); Regelpad- en
    Optimalisatie-samenvatting i.p.v. de volledige interactieve tijdlijn/grafiek, met akkoord
    bewust kleiner gehouden (B, E); Sensoren (C); Instellingen per apparaattype (D); huisniveau
    - buitenbron + house_priority per ruimte (F); een kleine, statische grafiek per apparaat (G),
    opgezet op dezelfde databron (`history/history_during_period` op heater.source/.climate,
    `chartSeries()` letterlijk geport) als de latere volledige zoom/pan-versie, zodat die er
    zonder ombouw bovenop kan - zelfde controle gedaan voor B/E: die gebruiken ook al
    `panel/state`, dezelfde route als de volledige tabs, dus geen ombouw-risico daar. Daarna een
    visuele verbeterslag tegen `docs/dashboard-richtlijnen.md`: ontbrekende `--vcc-*`
    kleurvariabelen alsnog gedefinieerd (ze bestonden alleen in vcc-panel.js's eigen shadow
    root), mobiel/desktop/licht/donker gecontroleerd.
  - ✅ Richtlijn 3 "Uitleg in gewone taal" bovenaan elk tabblad (2026-12-15): toegevoegd aan
    Regelpad/Optimalisatie/Sensoren/Instellingen/Grafieken.
  - ✅ Pariteitsinventaris (2026-12-15, alleen-lezen): `docs/design/dashboard-pariteit.md` - elk
    onderdeel van `vcc-panel.js` naast de status in het dev-paneel, plus waar de huisbrede
    instellingen nu staan (basis voor een Huis-pagina).
  - **Besluit (2026-12-15, de eigenaar)**: de SHC-koppeling-tab vervalt (geen meerwaarde); binnen
    Regelpad vervallen de uitklapbare "Rekenpad nu"-laagweergave en de Beslissingen-tijdlijn - de
    Stap B-samenvatting blijft dé Regelpad-weergave. Grafieken en geleerde data blijven wel
    behouden en moeten volledig worden overgezet. Vastgelegd als uitzondering op richtlijn 10 in
    `docs/dashboard-richtlijnen.md` en in de pariteitstabel (🗑️ bewust vervallen).
  - ✅ Bedieningsblok (2026-12-15): thermostaat uit/automatisch, werkwijze (Lerende regeling/
    Bandregeling/Eco van de kachel/1-op-1 doorgeven, met uitleg), Doorleren aan/uit en de
    handmatige stand (Automatisch/Uit/Low/Medium/High), per apparaat - tekst en opties
    letterlijk geport uit vcc-panel.js's MODE_NAMES/MODE_WHO/MODE_HELP/MANUAL_POWERS. Geen
    nieuw backend-veld nodig (panel/state had alles al); hvac/handmatige stand via
    climate.set_hvac_mode/set_fan_mode, werkwijze/Doorleren via de bestaande
    panel/set_operating_mode/panel/set_keep_learning.
  - ✅ Instellingen, volledige lijst + export/import/backup (2026-12-15): de oude handgekozen
    subset (Stap D) vervangen door elk veld dat `panel/settings` zelf teruggeeft
    (number.SPECS) - dus automatisch compleet, nooit meer uit de pas met number.py. NAME_NL/
    DESC_NL zijn een letterlijke port van vcc-panel.js's SPEC_NAMES/SPEC_DESC_NL. Per apparaat
    ook: "Regelpad exporteren" (huidige stand/beslissing, zonder de bewust vervallen
    beslissingen-tijdlijn) en, voor beheerders, "Backup downloaden"/"Backup herstellen"
    (instellingen + geleerde waarden, via de bestaande panel/export_settings/
    panel/import_settings).
  - ✅ Optimalisatie: de verliesgetal-grafiek (`_lossChart`, 2026-12-15) - letterlijke port,
    zelfde assen/stippen/"nu"-lijn, vaste breedte i.p.v. de volle-tab-breedte van het oude
    paneel.
  - ✅ Grafieken: interactieve zoom/pan-grafiek, deel 1 (2026-12-15) - letterlijke port van
    renderTimeChart/renderNav/_zoomBar/_wireNav/_wireChart, per apparaat zelfstandig te zoomen,
    legenda-aan/uit, hover-tooltip. Vervangt Stap G's statische grafiek (verwijderd, was dode
    code). Zonder de "Rekenpad openen"-knop (hoort bij de bewust vervallen Regelpad-historie).
  - ✅ Grafieken: verwacht-en-gedaan-grafiek, deel 2 (2026-12-16) - per apparaat onder de eerste
    grafiek, eigen onafhankelijke zoom/pan, kamer vs. voorspelling/zonder-ingreep
    (`panel/forecasts`) en gevraagd vs. geleverd vermogen (`panel/path`, alleen de cijferreeks,
    niet de Regelpad-historie-weergave zelf). Hiermee is de interactieve-grafiek-stap (deel 1 +
    deel 2) volledig.
  - ✅ Huis-pagina (2026-12-16, op instructie van de eigenaar in plaats van de wizard) - een
    nieuwe derde tab "Huis" naast Ruimtes/Huis-overzicht: de buitenbron-keuze (verplaatst van
    bovenaan Ruimtes, waar die "vaag bovenin" stond), een overzichtstabel met house_priority per
    ruimte, en de gedeelde "algemeen"-instellingen (alles buiten HEATER_KEYS) die voor elke
    kachel tegelijk gelden, inclusief de "verschilt per kachel"-badge.
  - ✅ NL/EN-pass over het hele dev-paneel (2026-12-16) - letterlijke port van vcc-panel.js's
    `t()`/`T()`-systeem: LANG/LOC uit `hass.locale.language` (alleen bij de eerste render, geen
    extra re-render per taalwijziging - zelfde gedrag als productie), alle statische tekst
    (Bediening, Regelpad, Optimalisatie, Sensoren, Instellingen, beide interactieve grafieken, de
    Huis-pagina, de koppen/tabs/footer) door `t()`/`T()` gehaald, met een eigen `const EN = {...}`
    aan het eind van het bestand. Interne sleutels (data-attributen, de vloernaam-Set-sleutel)
    blijven bewust onvertaald. Handmatig geverifieerd in de lokale test-HA met de taal op zowel
    Nederlands (geen regressie) als Engels (alles rendert natuurlijk Engels, console schoon). De
    instellingen-wizard is op instructie van de eigenaar (2026-12-16) overgeslagen - niet
    gevraagd, lagere prioriteit.
  - ✅ **Toetsronde tegen het ontwerp** (2026-12-16, op verzoek van de eigenaar nadat die het
    paneel live bekeken had): het paneel punt voor punt getoetst aan "UI-ontwerp VCC-paneel
    (fase 4e)" en de feedback van de eigenaar, en vier echte afwijkingen hersteld:
    - Een huisbalk toegevoegd, altijd zichtbaar boven alle drie tabs: buitentemperatuur, totale
      warmtevraag (de ketelrij), kamers op doel, welke ruimtes nu verwarmen - ontbrak volledig.
      "Stookseizoen" uit het ontwerp bewust niet gebouwd: VCC kent dat begrip niet, niet
      verzinnen - blijft een open punt.
    - Ruimtelijst: temperatuur per ruimte toegevoegd (stond er niet, alleen vraag%), plus een
      "Woning (totaal)"-regel onderaan.
    - Navigatie Huis-overzicht → ruimte: een ruimte-kaart in het CV-netwerk had geen
      `data-room` en geen tab-wissel, dus klikken deed niets. Hersteld.
    - Instellingen per ruimte toonde alle 22 `number.SPECS`-velden per apparaat, dus ook de 11
      velden die nu (sinds de Huis-pagina) dubbel op de Huis-tab staan. Toont nu alleen de
      apparaat-eigen velden (HEATER_KEYS) plus room_priority.
    Niet veranderd, met reden: `_openBlocks` (welk blok open staat - Bediening/Regelpad/...)
    is al panel-breed en blijft dus al staan bij het wisselen van ruimte; dat klopte dus al.
  - ✅ **Huisstatus-kaart, SHC-geïnspireerd** (2026-12-16, eerste stap van een gefaseerde
    visuele verbeterslag - de eigenaar wil dit stap voor stap, niet in één keer). Van de platte
    huisbalk (losse tekstregels) naar vier echte kaarten (zelfde `.card`/`h3`/`.big`/`.sub`-
    patroon als de rest van het paneel, richtlijn §2: titel klein/grijs, groot getal, uitlegregel
    eronder, max. 4 naast elkaar / 2 op telefoon): Buiten (+ bron), Warmtevraag (+ bron: ketel of
    gemiddelde), Kamers op doel, Verwarmt nu. Geverifieerd: desktop licht/donker, mobiel (375px,
    2 kolommen, geen horizontaal scrollen), console schoon. SHC-presets/niveaus en een
    tijdlijnbalkje zijn bewust niet overgenomen - VCC kent geen vaste niveaus of schema's, dat
    zou een functie tonen die niet bestaat. De ronde wijzerplaat-stijl is nog niet gebouwd: puur
    visueel, geen functie, hoort bij een latere stap als de eigenaar dat wil.
  - ✅ **Huisstatus-kaart, tweede bijstelling** (2026-12-16, de eigenaar stuurde een SHC-
    huiskaart-screenshot: één kader met een kop en daaronder informatiesegmenten gescheiden door
    een fijn lijntje - niet losse kaarten naast elkaar). Herbouwd als één `.card` met een kop
    (huisicoon + "Woning") en een `.hb-segs`-rij van segmenten (`_houseSegment()`: klein
    icoon+label, groot getal, korte uitleg), elk gescheiden door `border-left`. Op huisniveau nu
    vooral basisaflezing i.p.v. de losse kaarten: **CV** (de ketel/regelaar-vraag) en **Euroms
    totaal** (hoeveel van alle stage-apparaten nu verwarmen + hun gemiddelde vermogen, uit de al
    bestaande `power_low`/`power_medium`-instellingen - geen verzonnen getal) zijn de twee nieuwe
    segmenten, naast Buiten/Kamers op doel/Verwarmt nu die er al stonden ("Warmtevraag" als
    los segment is vervallen, zit nu in het CV-segment). `_houseSegment()` is een los stukje
    juist zodat een **energiesegment** (gasverbruik CV, elektrisch verbruik Euroms - expliciete
    toekomstwens van de eigenaar) er later zo naast kan zonder de kaart te herbouwen; nu nog niet
    gevuld, VCC meet geen verbruik en dat wordt niet verzonnen. Mobiel (375px) wrapt naar 2
    kolommen. Getest: node --check, testsuite (242 passed); niet live herladen in de lokale
    test-HA omdat de eigenaar daar net in zat (paneelregistratie heeft een herstart nodig, zelfde
    cachebuster-fix als hierboven zorgt dat de browser 'm dan ook echt ophaalt) - visuele
    controle met een screenshot volgt zodra de eigenaar herstart.
  - ✅ **Huisstatus afgemaakt + Huis-overzicht verplaatst + één bewerkplek per instelling**
    (2026-12-16, derde ronde feedback op dezelfde kaart).
    - **Kop afgemaakt**: huisicoon + "Woning" + een statusbadge (Verwarmt/Rustig) + een rond
      statusicoon rechts (vlam, rood als er iets verwarmt) - dezelfde SHC-hiërarchie als de
      segmenten zelf, nu ook in de kop. Dunne scheidingslijn onder de kop.
    - **Huis-overzicht is geen aparte tab meer**: staat nu als eerste ingang bovenaan de
      ruimtelijst (`data-view="house"`, zelfde generieke tab-klikafhandeling als voorheen). Het
      CV-schema verschijnt dan rechts, in dezelfde tweedelige indeling als een ruimte - precies
      wat de eigenaar vroeg ("of je klikt een ruimte aan... of je opent Huis-overzicht... beide
      rechts"). De techniek bleek niet lastig, dus de terugvaloptie (knop bovenaan het menu) was
      niet nodig. De Huis-tab (algemene instellingen) blijft een eigen tab.
    - **House-prioriteit: één bewerkplek, teruggedraaid naar de oorspronkelijke keuze.** Eerst
      per abuis naar de ruimte-instellingen verplaatst op basis van een eerdere, onjuiste lezing
      van de feedback - de eigenaar corrigeerde dat: hij wil 'm juist op de Huis-tab houden, maar
      dan maar op ÉÉN plek. Eindstand: de per-ruimte-tabel op de Huis-tab is de enige bewerkplek
      (`_setHousePriority()`, schrijft naar alle apparaten van die ruimte tegelijk, niet naar het
      hele huis); het ruimtedetail toont de waarde alleen nog read-only met een verwijzing
      ("ingesteld op de Huis-tab"). **Tweede, zelf gevonden bug van dezelfde soort**: Room-
      prioriteit stond óók nog in de "Algemeen (geldt voor alle kachels)"-lijst op de Huis-tab
      (naast zijn juiste, enige bewerkplek per apparaat in Instellingen) - dat zou room_priority
      bij een wijziging daar identiek naar elk apparaat in het hele huis hebben geschreven, i.p.v.
      per ruimte te verschillen. Beide nu uitgesloten uit die gedeelde lijst (`_houseSettingsPage`
      se `general`-filter); elke instelling heeft weer precies één bewerkplek.
    - Getest: node --check, testsuite (242 passed), en live in de lokale test-HA: desktop
      licht/donker, mobiel 375px (2 kolommen, geen horizontaal scrollen), navigatie
      Huis-overzicht ↔ ruimte, House-prioriteit wijzigen op de Huis-tab en terugzien in het
      ruimtedetail, console schoon.
  - ✅ **Vierde ronde feedback (SHC-screenshots van het huisoverzicht en de linkermenu-
    referentie)** (2026-12-16).
    - **Verhoudingen en CV-schema-breedte**: de segmenten in de huisstatus-balk stonden te
      ver uitgerekt (`flex:1 1 140px` vulde de hele breedte) - nu `flex:0 1 auto` met een
      max-breedte, zodat ze hun eigen inhoud volgen i.p.v. zich kunstmatig uit te rekken.
      Het Huis-overzicht (CV-schema) stond "piepklein" in een rechterpaneel met veel lege
      ruimte ernaast: `.detail` kreeg `flex:1 1 480px` (benut nu de beschikbare breedte i.p.v.
      op zijn eigen inhoudsbreedte te blijven staan) en elke schema-SVG een ruimere
      `max-width` (`displayWidth = width + 220`), zodat het echt meeschaalt met het paneel.
    - **Linkermenu in SHC-stijl**: ruimtes zijn nu kaartjes (ronde "wijzerplaat" met de
      kamertemperatuur, naam, een statusregel met doel en vraag-%, een vlam-badge als er
      verwarmd wordt, en een chevron) i.p.v. platte rijen - gegroepeerd onder dezelfde
      verdiepingkoppen als voorheen, "Woning (totaal)" staat nog onderaan. Alleen bestaande,
      echte velden (`current_temperature`, `target_temperature`, `demand_percent`).
    - **Huis uit de tabs, in het linkermenu**: de tabs "Ruimtes"/"Huis" bovenin zijn weg. Een
      "Huis"-kaartje (zelfde stijl als de ruimtekaartjes, met huisicoon) staat bovenaan de
      ruimtelijst; kiezen toont rechts een Huis-pagina (`_housePage()`) met een eigen
      SHC-achtige knoppenrij (hergebruikt `.block-buttons`/`.block-btn`) naar "Overzicht"
      (CV-schema + Euroms, zie hieronder) en "Instellingen" (wat hiervoor `_houseSettingsPage`
      als enige inhoud toonde - ongewijzigd, nu alleen binnen deze subnavigatie). Eén
      bewerkplek per instelling blijft gelden; navigatie van een ruimtekaart in het schema
      naar die ruimte is ongemoeid gebleven en werkt nog.
    - **Eurom-overzicht + meter-placeholders**: naast de CV (ketel/radiatorschema) staat nu
      ook een Euroms-blok: een kaartje per elektrische kachel (alle `backend_kind === "stage"`
      -apparaten, over alle ruimtes), met naam, ruimte, stand (Uit/Low/Medium/High) en
      vermogen-% - dezelfde berekening als de huisstatus-balk's Euroms-segment
      (`power_low`/`power_medium`, High = 100%). Bij de CV een gasmeter-icoon, bij de Euroms
      een elektriciteitsicoon, allebei met het label "volgt nog" - de eigenaar was uitdrukkelijk
      dat hier nog geen functie achter zit; geen getal, niets verzonnen.
    - **Huisheader**: het tekstbadge (Rustig/Verwarmt) is weg, het ronde vlam-icoon rechts
      blijft. Ernaast verschijnt nu een los elektrisch-icoon zodra minstens één Eurom aan
      staat (CV en Euroms zijn twee aparte systemen die allebei onafhankelijk aan kunnen
      staan, dus bewust niet samengevoegd in één icoon).
    - Getest: node --check, testsuite (242 passed), en live in de lokale test-HA (die de
      eigenaar had laten draaien bleef gewoon door tijdens het bewerken - de hash-cachebuster
      uit de vorige ronde laadt de nieuwe JS zonder herstart): desktop breed, mobiel 375px,
      licht/donker, Huis-kaartje → Overzicht/Instellingen-subnav, Euroms-blok, ruimte-navigatie
      vanuit het linkermenu, console schoon.
  - ✅ **Correctie op de vierde ronde ("nog steeds niet in verhouding")** (2026-12-16, nog
    dezelfde dag): de eigenaar stuurde een screenshot terug - de segmenten in de huisstatus-
    balk hadden nog steeds vreemde gaten (oorzaak: `.hb-seg` had een `min-width:110px` die
    korte content kunstmatig breed maakte, nu weg - een segment is nu precies zo breed als
    zijn eigen inhoud). Het Huis-overzicht had bovendien dubbele koppen ("Huis-overzicht" +
    "CV Installatie" + "Buiten" op twee plekken) en CV/Euroms stonden nog onder elkaar met
    veel lege ruimte rechts, niet echt naast elkaar zoals gevraagd: nu één kopregel (alleen
    "Buiten: X°"), en CV Installatie / Euroms in een echte tweekoloms rij
    (`.house-ov-grid`/`.house-ov-col`, flex-wrap voor mobiel). Als extra zekerheid tegen de
    gemelde afkapping aan de linkerrand van het linkermenu (zelf niet kunnen reproduceren)
    is `box-sizing: border-box` nu overal gezet. Getest: node --check, testsuite
    (242 passed), en live op exact de resoluties die de eigenaar noemde (1530×940, 1280×800)
    plus mobiel 375px: geen afkapping, geen lege ruimte rechts, CV en Euroms zichtbaar naast
    elkaar (of gestapeld op smallere breedte), Gas-/Elektra-placeholders bij allebei
    zichtbaar, console schoon.
  - ✅ **Correctie op de vijfde ronde ("linker menu... nog steeds niet in style", Euroms/CV
    niet in dezelfde verhouding/opzet, gas-/elektra-aansluiting nog niet getoond)** (2026-12-16,
    nog dezelfde dag). Drie punten, één voor één:
    1. **Linkermenu-kaartjes hadden nog geen kader**: alleen de "Huis"-kaart had een
       achtergrond+rand, de gewone ruimtekaartjes en "Woning (totaal)" nog niet (`.room-card`
       had alleen hover/selected-achtergrond, geen rust-achtergrond/rand). Nu heeft elke
       ruimtekaart én de totaalregel dezelfde `background`/`border`/`border-radius` als de
       Woning-kop.
    2. **Euroms is nu een echt schema, geen losse kaartjes meer**: een nieuwe `_euromNetwork()`
       hergebruikt dezelfde geteste geometrie (`buildRiserSegments` uit `vcc-pipes.js`) en
       dezelfde opzet/verhoudingen als het CV-schema (`_houseNetwork`) - verdiepingkoppen,
       in-/uitklappen (eigen, onafhankelijke klap-status per schema), een kaart per Eurom-
       apparaat met naam/ruimte/stand/vermogen%, klikbaar naar de ruimte. Eén duidelijke
       amberkleurige elektra-leiding (`#e0a800`) in plaats van het CV-schema's rood/blauwe
       aanvoer/retour-paar (elektriciteit heeft geen apart "retour"-stuk). De oude platte
       `_euromOverview()`-kaartjeslijst en bijbehorende CSS zijn verwijderd.
    3. **Gas-/elektra-aansluiting als zichtbaar ankerelement**, niet meer als klein tekstje in
       de kopregel: bij het CV-schema staat nu, naast de bestaande ketelkaart, een eigen
       "GAS-AANSLUITING"-kader (stippellijn, meter-icoon, "Nog geen functie - volgt later");
       bij het Euroms-schema staat linksboven, als het échte ankerpunt van de elektra-leiding
       (zoals de ketel dat is voor de CV-leiding), een "ELEKTRA-AANSLUITING"-kader in dezelfde
       stijl. Beide zijn bewust inert: alleen icoon + label + "volgt later", geen getal, niets
       verzonnen - exact zoals de eigenaar vroeg ("hier zit dan nog geen functie achter").
    Getest: node --check, testsuite (242 passed), en live op exact de drie genoemde
    resoluties (1530×940, 1280×800, mobiel 375px): ruimtekaartjes en "Woning (totaal)" met
    kader op alle drie, Euroms-schema met amber-leiding/verdiepingen/apparaatkaarten zichtbaar
    naast (breed scherm) of onder (mobiel) het CV-schema, Gas-aansluiting bij de ketel en
    Elektra-aansluiting bovenaan het Euroms-schema beide zichtbaar als ankerkader, console
    schoon.
  - ✅ **Zevende ronde ("verhouding klopt niet en het zit niet in dezelfde kaart", navigatiekader,
    ruimte-overzichtspagina opmaken)** (2026-12-16, nog dezelfde dag). Drie onderdelen:
    1. **Huis-overzicht in één kaart, zelfde schaal**: CV en Euroms stonden nog in twee losse
       kolommen zonder gezamenlijk kader, en elk schema schaalde zijn eigen SVG onafhankelijk
       naar de kolombreedte (`width:100%` t.o.v. de eigen viewBox) - met weinig ruimtes/apparaten
       (Euroms) werd dat juist groter, met veel (CV) juist kleiner: vandaar "piepklein CV,
       reusachtig Euroms". `_houseNetwork`/`_euromNetwork` kregen een `minWidth`-parameter;
       `_houseOverviewBody` berekent vooraf (zonder te renderen) de natuurlijke breedte die
       elk schema zelf nodig zou hebben en geeft het grootste van de twee als gezamenlijke
       ondergrens aan allebei mee, zodat de zoomfactor - en dus kaartgrootte/leidingdikte/
       lettergrootte - exact gelijk is. Beide schema's staan nu samen in één `.card`
       ("Huis-netwerk") met één buitentemperatuur-regel.
    2. **Navigatiekader in het linkermenu**: op verzoek van de eigenaar staat de hele
       navigatielijst (Huis, elke ruimte per verdieping, Woning totaal) nu in ÉÉN kader
       (`.nav-frame`, dezelfde `.card`-stijl), met platte rijen erbinnen i.p.v. een los kader
       per knop (dat was de vorige-ronde-aanpak, nu vervangen op expliciete instructie) - met
       een duidelijke hover-/geselecteerd-achtergrond per rij.
    3. **Ruimte-overzichtspagina opgemaakt volgens het SHC-concept**: een hoofdkaart
       (`_roomHoofdkaart`: naam + werkwijze-badge uit de eerste apparaat-state + vlam, een
       grote wijzerplaat met kamertemperatuur en de bestaande ±0,5°-stepper op het doel, een
       "Nu"-blokje (vraag%, gemiddeld Levert%, Doorleren aan/uit) en "Verwacht komend uur"
       (`expected_demand_percent`, al bestaand veld)) en een grafiekkaart
       (`_roomGrafiekkaart`: "Laatste 24 uur en de komende 12", de bestaande zoom/pan- en
       verwacht-en-gedaan-grafiek, nu altijd zichtbaar i.p.v. achter een knop) staan naast
       elkaar op brede schermen, gestapeld op smalle. Daaronder de bestaande compacte
       apparaatkaarten, dan de knoppenrij Bediening/Regelpad/Optimalisatie/Sensoren/
       Instellingen (nu een 3-koloms grid). **Open keuze, expliciet niet zelf ingevuld**: een
       "standaard min/°C"-cijfer stond in de vraag maar heeft geen duidelijk bestaand veld -
       weggelaten i.p.v. verzonnen. **Bewuste scope-keuze, gemeld i.p.v. zelf besloten**: de
       knoppen openen (nog) geen losstaande dialogen - dit dev-paneel heeft geen dialoog-
       systeem, dus hergebruiken ze de bestaande inklapbare panelen; een aparte, altijd-
       zichtbare "Detailkaart" (Temperaturen/Verwarming/Leren/Sensoren/Apparaten als eigen
       samenvatting) is niet gebouwd - de bestaande Regelpad/Sensoren/Apparaten-inhoud blijft
       bereikbaar via die knoppenrij in plaats van verdubbeld te worden. Zie het laatste
       voortgangsbericht naar de eigenaar voor deze twee punten.
    Getest: node --check, testsuite (242 passed), live op 1530×940, 1280×800 en mobiel 375px:
    Huis-netwerk als één kaart met gelijke schaal, navigatiekader met platte rijen, ruimte-
    overzichtspagina met hoofdkaart+grafiekkaart naast elkaar (breed) / gestapeld (mobiel),
    console schoon. `docs/design/dashboard-pariteit.md` bijgewerkt.
  - ✅ **Achtste ronde: dialoogsysteem + altijd-zichtbare Detailkaart** (2026-12-16, nog dezelfde
    dag - de twee punten die de zevende ronde bewust openliet, nu alsnog gebouwd op expliciete
    instructie).
    1. **Klein dialoogsysteem**: een modaal venster (`.dialog-backdrop`/`.dialog-panel`) met
       titel, sluitknop, Escape (keydown-listener op shadowRoot) en klik op de backdrop zelf
       (niet doorgebubbeld vanuit de inhoud) om te sluiten, `role="dialog"`/`aria-modal`,
       scrollbaar (`max-height`/`overflow-y`) zodat het ook op mobiel past. De dialoog krijgt
       na elke render focus, zodat Escape meteen werkt. Nieuwe state: `this._activeDialog`
       (welk blok nu open staat, of null) - `_openBlocks` blijft ongewijzigd het lazy-load-
       spoor voor apparaat-data, niet meer de fold-zichtbaarheid.
    2. **Knoppenraster opent dialogen i.p.v. folds**: de vijf bestaande onderdelen (Bediening,
       Regelpad, Optimalisatie, Sensoren, Instellingen) zijn naar een dialoog verplaatst met
       dezelfde renderfuncties, letterlijk ongewijzigde inhoud (`_roomBlockBody`, uit de oude
       `_roomDetailBlocks` getrokken) - alleen de plek is anders. De folds onder de knoppenrij
       zijn weg.
    3. **Altijd-zichtbare Detailkaart** (`_roomDetailkaart`): vijf vaste kopjes (icoon+kop+
       rijen label/waarde) - Temperaturen (kamer/doel/buiten), Verwarming (vraag nu, per
       apparaat gevraagd/stand, laatste beslissing), Leren (periodes geleerd + voortgangsbalk,
       link naar "Resetten" in de Optimalisatie-dialoog), Sensoren (status + eventuele
       waarschuwingen) en Apparaten (naam + type). Alles uit dezelfde `this._deviceStates`/
       accessor-functies die de bestaande onderdelen al gebruikten - geen nieuwe databron of
       websocket-koppeling. "Verwarmingstijd vandaag" en "vraagt warmte sinds" bestaan niet als
       veld in panel/rooms of panel/state en zijn dus niet gebouwd (niet verzinnen); het
       "standaard min/°C"-cijfer uit een eerdere ronde komt uit de SHC-voorbeeldkaart zelf en
       heeft geen VCC-equivalent, dus ook terecht niet gebouwd.
    Staat onder de hoofdkaart/grafiekkaart, boven de apparaatkaarten en de knoppenrij.
  - ✅ **Negende ronde: dialoogsysteem teruggedraaid naar panelen, kaders per ruimte, dial
    opent echte thermostaat, 2 kolommen overal, grafieken-bug opgelost** (2026-12-16, nog
    dezelfde dag - directe correctie van de eigenaar op de achtste ronde hierboven).
    1. **Geen modale dialogen meer**: op uitdrukkelijke instructie ("de popups moeten geen
       popups zijn maar vensters die eronder worden weergegeven of niet, vaste volgorde")
       is het modale dialoogsysteem van de achtste ronde volledig teruggedraaid. De vijf
       knoppen (Bediening, Regelpad, Optimalisatie, Sensoren, Instellingen) zetten weer een
       paneel aan/uit (`_openBlocks`, nu weer zowel zichtbaarheid als lazy-load-spoor), de
       panelen staan onder de kaarten in de vaste volgorde van de `BLOCKS`-array, meerdere
       tegelijk open mag. `_roomDialog`, `.dialog-*`-CSS en de Escape/backdrop-afhandeling
       zijn verwijderd; `_roomBlockBody` bleef staan (ongewijzigde renderfuncties, nu weer
       inline getoond i.p.v. in een overlay).
    2. **Kaders per ruimte binnen het navigatiekader**: elk ruimte-kaartje (`.room-card`,
       ook "Huis") en de "Woning (totaal)"-rij krijgen weer een eigen rand, genest in het
       ene buitenste navigatiekader (`.nav-frame`) - beide niveaus nu samen, in plaats van
       het ene kader dat de zesde ronde daarvoor in de plaats zette.
    3. **Temperatuurwijzerplaat opent de echte thermostaat**: een klik op de grote dial
       dispatcht Home Assistant's eigen `hass-more-info`-event met de climate-entiteit van
       het apparaat in die ruimte - bij één apparaat direct, bij meerdere eerst een kleine
       keuzelijst (apparaatnamen) die er zelf ook een opent. Geen eigen thermostaat-UI: het
       echte HA-venster (met modus, ventilator, +/-) opent, getest voor zowel één als twee
       apparaten.
    4. **Twee kolommen doorgevoerd**: de Detailkaart (Temperaturen+Verwarming links, Leren+
       Sensoren+Apparaten rechts), elk paneel bij meerdere apparaten (Bediening, Regelpad,
       Optimalisatie, Sensoren, Instellingen - één kolom per apparaat, `.device-cols`), en
       de Instellingen-pagina van de Huis-tab (house-prioriteit per ruimte, de "Algemeen"-
       velden, `.wfields`) - overal met een enkele kolom op smalle schermen (≤720px).
    5. **"Laden…"-bug bij de grafieken gevonden en opgelost**: sinds de Grafiekkaart altijd
       zichtbaar werd (zesde ronde) was er geen knop meer die `_openBlocks` met "grafieken"
       vulde, en dus riep niets `_ensureDeviceHistories()`/`_ensureDeviceForecasts()` nog aan
       - de historie werd dus nooit meer opgehaald. Opgelost door die twee aanroepen
       onvoorwaardelijk te maken (bij de eerste ruimte in `_init()` en bij elke ruimtewissel),
       net als al gold voor Bediening/Regelpad. De grafieken zelf (zoom/pan, stand-kleurstrip,
       legenda, verwacht-en-gedaan) bleken al een letterlijke port van het oude paneel te zijn
       (zelfde databron, `chartSeries()`/`renderTimeChart()`), met de kleuren van het nieuwe
       ontwerp (`--vcc-room`/`--vcc-eurom`/`--vcc-target`) - geen verdere herbouw nodig, alleen
       deze aanroep-bug.
    Getest: node --check, testsuite (242 passed), live op 1530×940, 1280×800 en mobiel 375px
    met een ruimte met twee apparaten (Bijkeuken): dial opent de keuzelijst en daarna het
    echte HA-thermostaatvenster, een ruimte met één apparaat (Keuken) opent dat venster
    direct, drie panelen tegelijk aan in vaste volgorde, twee kolommen in Detailkaart/panelen/
    Instellingen (één kolom op mobiel), grafieken laden en tonen data op alle drie formaten,
    menu met kaders per ruimte én om het geheel, console schoon (alleen de bekende, onschuldige
    ServiceWorker/custom-element-herregistratie-meldingen).
  - ❌ Fase 5 (module-opsplitsing van het bestaande `vcc-panel.js`) - **losgelaten (2026-12-15,
    expliciet herbevestigd door de eigenaar)**: dat oude productiepaneel wordt niet meer
    opgesplitst of verder ontwikkeld, we ontwerpen een nieuw paneel volgens het eigen plan
    (dit dev-paneel). `vcc-panel.js` blijft puur als werkende back-up staan tot de cutover,
    zoals hierboven al stond - niet meer als een eigen vervolgfase behandelen.
  - ✅ **Tiende ronde: apparaatkaarten openen hun eigen thermostaat, knopstijl geünificeerd,
    instellingen per categorie, kaders om apparaat-elementen, grafieken terug achter een knop
    + ruimte-grafiek, Optimalisatie gedeeld per ruimte, elektra-icoon naast de vlam**
    (2026-12-16, correctie/uitbreiding op de negende ronde).
    1. **Apparaatkaarten klikbaar**: elke apparaatkaart (kraan/Eurom) onder de hoofdkaart
       dispatcht nu ook `hass-more-info` voor zijn eigen climate-entiteit (hergebruikt de
       bestaande generieke `[data-thermostat-pick]`-afhandeling) - voorheen deed alleen de
       grote wijzerplaat dat.
    2. **Eén knopstijl overal**: `.chip` had buiten de ronde stepper-variant geen enkele
       CSS-regel - de meeste knoppen (bereik/zoom, export/backup/reset, incl. de door de
       eigenaar genoemde "Resetten in Optimalisatie…") waren dus ongestylede browserknoppen.
       Nu één basisregel (`.chip, .btn-pill`: pil-vorm, hover/actief/disabled-status).
    3. **Instellingen per apparaat in categorieën**: `_settingsForDevice` toont de velden niet
       langer als platte tabel maar gegroepeerd (Regeling/Vermogen/Overmeting/Timing/Overig),
       elke categorie een eigen kader binnen de apparaatkaart, met de bestaande 2-koloms
       `.wfields`-opmaak van de Huis-tab.
    4. **Kaders om apparaat-elementen**: `.sensor-device` (alle per-apparaat-blokken in elk
       paneel) en `.device-card` hebben nu zelf ook een kader/achtergrond, net als de rest.
    5. **Grafieken weer achter een knop**: de Grafiekkaart (negende ronde: altijd zichtbaar)
       is verwijderd; "Grafieken" staat weer in de knoppenrij. Apparaatgrafieken staan nu
       naast elkaar in `.device-cols` (net als Optimalisatie), met daarboven een nieuwe
       ruimte-brede grafiek (kamertemperatuur + doel). Er bestaat geen eigen tijdreeks voor
       "ruimte" los van een apparaat, dus die hergebruikt de kamer-/doelreeks van het eerste
       apparaat met historie (zelfde gedeelde kamersensor/doel) - geen nieuwe databron. De
       onvoorwaardelijke historie-ophaal-aanroepen van de negende ronde (nodig toen de
       grafiek altijd zichtbaar was) zijn weer voorwaardelijk op "grafieken staat open".
    6. **Optimalisatie: één Learner per ruimte, niet per apparaat**: `room.py` geeft elk
       apparaat in dezelfde ruimte letterlijk hetzelfde Learner-object - de periodes/
       verliesgetal-tabel/kp/ki stonden dus verdubbeld in de UI terwijl het inhoudelijk
       altijd hetzelfde cijfer was. Nu één gedeeld ruimteblok bovenaan (uit het eerste
       apparaat met geldige state), en per apparaat alleen nog of doorleren vóór dat ene
       apparaat aan staat (dat kan wél verschillen, want dat is een controller-instelling).
    7. **Kleurstelling**: geen losse kleuren verzonnen - de bestaande `--vcc-*`-variabelen/
       `--error-color`/`--primary-color` en de al bestaande amber `#e0a800` (elektra-
       aansluiting in het Huis-netwerk) volgen al de bedoelde logica (rood=CV, amber=
       elektrisch, oranje=kamertemperatuur, blauw=doel, cyaan=UI-accent); de eerder gemelde
       "zwart/grijs/wit"-indruk kwam vooral van de ongestylede knoppen (punt 2), niet van
       ontbrekende kleuren. Gedocumenteerd in `docs/design/dashboard-pariteit.md`.
    8. **Elektra-icoon naast de vlam** (eigen toevoeging, niet in het oude paneel): een
       nieuwe SVG (`ICONS_SM.elecHeat`, vereenvoudigd paneelradiatortje met warmtegolfjes,
       zelfde lijnstijl/grootte als de vlam, kleur `#e0a800`) naast de vlam in het Huis-
       overzicht, de linkermenu-ruimtekaarten en de ruimte-hoofdkaart, zodra een stage/
       Eurom-apparaat in die ruimte `output_percent > 0` heeft (CV-vlam en elektra-icoon
       kunnen tegelijk aan staan). Geen tekst/badge, net als de vlam. De huiskop bleek al
       een los "elektra aan"-icoon te hebben (`ICONS_SM.elecMeter`, een bliksempje) -
       vervangen door hetzelfde radiator-icoon, zodat alle drie plekken nu consistent zijn;
       `elecMeter` is verwijderd (niet meer gebruikt). Live geverifieerd door een Eurom in
       de lokale test-HA echt aan te zetten (Handmatige stand High + thermostaat aan): het
       icoon verschijnt dan naast de vlam op alle drie plekken en verdwijnt weer zodra het
       apparaat terug uit staat - niet alleen de aanname dat de logica klopt. Testopstelling
       na afloop teruggezet naar de oorspronkelijke stand.
    Correctie op de aanname in de feedback dat de grafieken bereikknoppen (1u/6u/24u/7d)
    zouden missen t.o.v. het oude paneel: die bestaan in `vcc-panel.js` ook niet (gecheckt
    met grep) - de zoom/pan/legenda/reset-opties waren al een letterlijke port, niets te
    porten hier.
    Getest: node --check, testsuite (242 passed), live op 1530×940, 1280×800 en mobiel 375px
    met Bijkeuken (2 apparaten) en Woonkamer/Keuken: apparaatkaart-klik opent het echte
    HA-thermostaatvenster, knoppen tonen duidelijk actief/hover, Instellingen toont de
    categorieën met kaders, Grafieken-knop toont ruimte-grafiek + apparaatgrafieken naast
    elkaar, Optimalisatie toont het gedeelde cijfer één keer, elektra-icoon verschijnt en
    verdwijnt naast de vlam met een echt aan/uit-gezet Eurom-apparaat (zie punt 8).
  - ✅ **Elfde ronde (2026-12-16)**, kaders/kleuren/compactheid/echte sensordata - uit een enkel
    bericht van de eigenaar (met 3 screenshots) plus een reeks losse coördinator-relays, elk
    apart afgevinkt:
    1. Periode-knoppen bij alle grafieken (ruimte- en apparaatgrafieken): "6 uur"/"12 uur"/"Hele
       periode", zoomt binnen de al opgehaalde 24u-historie (geen grotere backend-fetch) -
       `_rangePresets`/`_setChartRange`, eigen nieuwe feature (ook `vcc-panel.js` heeft dit niet,
       dus geen port). Live getest: knop zoomt het juiste grafiek-paar naar het juiste venster.
    2. Eén totaalkader (`.detail-frame`, eigen achtergrondkleur i.p.v. dezelfde kaartkleur als
       de onderdelen erin - anders vielen kader-in-kader-lagen tegen elkaar weg) om hoofdkaart +
       detailkaart + apparaten + knoppenrij/panelen, net als `.nav-frame` om de ruimtekaartjes.
       Apparaten hebben nu ook een eigen "Apparaten"-kader (`.device-cards-frame`).
    3. Bediening/Regelpad/Sensoren: per apparaat nu een volle-breedte kader (`.device-stack`)
       i.p.v. naast elkaar, met de inhoud intern in 2 kolommen (`.detail-cols`) - "kader-in-kader
       zoals bij Instellingen". Optimalisatie had dit patroon (ruimte-blok eerst, dan compact
       per-apparaat) al uit de tiende ronde.
    4. Grid-gat gedicht: `.device-cols`/`.wfields` gebruikten `1fr 1fr`, dus één losse
       config-entry-groep (bv. Woonkamers 2 kranen delen er één) of een oneven aantal velden
       liet een zichtbare lege tweede kolom staan - nu `repeat(auto-fit, minmax(Npx, 1fr))`.
    5. Kleuren levendiger: `--vcc-room`/`--vcc-eurom`/`--vcc-target` kregen nieuwe, fellere
       waarden (bewust losgelaten van richtlijn-6-pariteit met `vcc-panel.js`'s eigen kleuren
       voor dit nieuwe ontwerp); knoppen (`.chip`/`.btn-pill`/`.block-btn`) kregen een
       kleur-getinte rand, hover-tint en een gloed op de actieve staat i.p.v. plat grijs/cyaan.
    6. Kleurregel CV=rood/elektra=amber doorgevoerd waar nog rood stond voor elektra: de
       golfjes/stip in de Eurom-apparaatkaart (`_stageCardVisual`) en het bliksem-icoon in het
       Huis-netwerk-schema (`_euromIcon`, nu hetzelfde radiator-icoon als `ICONS_SM.elecHeat`,
       alleen de echte elektra-aansluiting/-leiding houdt de bliksem). Chart-kleuren
       (Kachelmeting al amber via `--vcc-eurom`) en de STAGE_FILL/STAGE_LEGEND-standkleuren
       (blauw/amber/rood als gedeelde vraag-intensiteitsschaal, geen apparaat-identiteit) waren
       al goed en zijn bewust ongewijzigd gelaten.
    7. Kraankaart kreeg hetzelfde warmtevraag-concept als de Eurom-kaart: een vraag% + rode balk
       uit `room.demand_percent` (bestaand veld), naast de bestaande boost-marge-info (geen
       dubbele cijfers, ander cijfer).
    8. Kopstijl: een dunne scheidingslijn onder elke kop/subkop (kamerkop, detailkaart-
       subkoppen `.detail-heading`, paneelkaders `.card h3`, `.sensor-device h5`) - geen
       kleur-markering, puur structuur, zelfde patroon als het bestaande `.hb-head`.
    9. Detailkaart: het dubbele "Apparaten"-blokje (alleen naam+type, verderop staan de echte
       apparaatkaarten al) verwijderd. "Sensoren" toonde alleen "Beschikbaar/Niet beschikbaar" -
       toont nu de echte per-sensor tabel (naam, meetwaarde, correctie, telt mee, status) plus
       de (gewogen) kamertemperatuur, via een nieuwe gedeelde `_sensorRows`/
       `_detailSensorSummary` - zelfde databron als het Sensoren-paneel, geen aparte
       gewicht-per-sensor of afwijkings-waarde beschikbaar in `panel/state`, dus niet verzonnen.
    Getest: node --check, testsuite (242 passed, ongewijzigd), live op 1530×940 en 375px mobiel
    op Bijkeuken (2 apparaten) en Woonkamer (2 kranen, 1 entry - bevestigd: rendert als één
    volle-breedte 2-koloms blok, geen bug).
    **Nog niet gedaan uit deze ronde** (volgende stap): de Huis-tab Instellingen-pagina (en de
    rest van de Huis-pagina) mist nog dezelfde totaalkader-structuur; de kopstijl-lijn is nog
    niet expliciet op de Huis-pagina/linkermenu gecontroleerd; de livelier-kleuren/knoppenstijl
    en de CV/elektra-kleurregel zijn nog niet vastgelegd in `docs/dashboard-richtlijnen.md`.
  - ✅ **Twaalfde ronde (2026-12-16)**, n.a.v. een directe vraag van de eigenaar over rode
    Eurom-iconen plus een reeks coördinator-relays:
    1. **Echte bug**: de rode CV-vlam/ring verscheen bij elke ruimte met warmtevraag
       (`room.demand_percent`), ook als alleen een Eurom (geen kraan/cv_zone) die vraag
       invulde. Nieuw `heating_on`-veld per kraan/cv_zone-apparaat in `panel_data.py`
       (bestond al voor het ruimteplaatje via `_heating_on(ctrl)`, nu ook naar het
       dev-paneel) en een nieuwe `_roomCvOn(room)` die dat echte veld gebruikt (niet
       `output_percent`, dat is voor setpoint/cv_zone de boost-marge-benutting, niet
       "verwarmt nu"). Amber ring als alleen de Eurom aan staat. Doorgevoerd in de
       hoofdkaart, de linkermenu-kaartjes en de huiskop-teller "Verwarmt nu".
    2. **Knopstijl** overgenomen van het SHC-header-voorbeeld: donker vlak blijft altijd
       donker vlak, actief/geselecteerd wordt een dunne gekleurde rand + gekleurde tekst,
       geen volle cyaan vulling meer ("die rare blauwe knoppen"). Nieuwe `.chip-action`-
       varianten (amber/rood/groen) klaargezet voor latere actieknoppen (export/backup/
       reset), nog niet overal toegepast.
    3. **Huis-tab totaalkader**: Overzicht én Instellingen zitten nu in hetzelfde
       totaalkader/kader-in-kader als de ruimtepagina - Buitentemperatuur, House-
       prioriteit per ruimte (2 kolommen) en Algemeen elk een eigen kader met kopstijl-
       lijn; de Overzicht/Instellingen-knoppenrij blijft zelf ongekaderd.
    4. **Bijgevonden lege-ruimte-bug**: de hoofdkaart had een vaste hoogte van 320px met
       veel lege ruimte eronder - leftover `flex: 1 1 320px` uit een oudere naast-elkaar-
       indeling (`.room-top-grid`, zesde ronde), die sinds de elfde ronde in de verticale
       `.detail-frame`-stack als vaste hóógte werd gelezen. Verwijderd, samen met de
       inmiddels ongebruikte `.room-top-grid`/`.room-grafiekkaart`-klassen.
    Getest: node --check, testsuite (242 passed), live op 1530×940 en 375px mobiel na een
    herstart van de lokale test-HA (backend-wijziging).
    5. **Data-reset in Optimalisatie**: "Resetten in Optimalisatie…" leidde nergens naartoe
       - bestaande admin-only backend-calls (`panel/reset_learning`, `panel/reset_calibration`,
       beide al in `panel_settings.py`, letterlijke port van vcc-panel.js's eigen "Leerdata/
       Kalibratie wissen") nu aangesloten vanuit dit paneel: een "Geleerde waarden wissen"-knop
       bij het gedeelde ruimteblok (reset_learning wist `self.learner.reset()` - en room.py geeft
       elk apparaat in een ruimte hetzelfde Learner-object, dus één entry_id volstaat voor de
       hele ruimte) en een "Kalibratie wissen"-knop per apparaat (reset_calibration is wél per
       apparaat, wist alleen `measurement.lead_learner`). Bevestiging in het paneel zelf
       (tweede klik), geen browserdialoog; vooraf een backup van de test-HA-opslag gemaakt.
    6. **Dropdown/invoervelden die buiten hun kader staken**: een `<select>` zonder breedte
       sizet naar zijn langste optietekst - nu `width:100%`/`max-width:100%` op elk veld in
       zijn kolom.
    7. **House-prioriteit per ruimte**: stond als 1 brede kolom met het invoerveld aan de
       verre rechterrand (een flex-space-between-rij die de volle kolombreedte kreeg) - nu een
       eigen `.prio-grid` met 2 kolommen en een compact veld vlak naast het label.
    8. **Statuswaarden-uitlijning**: alle label/waarde-rijen (Temperaturen/Verwarming/Leren/
       Sensoren/Regelpad/apparaatinfo) gebruikten flex+space-between, dus de waarde begon op
       een andere x-positie per regel afhankelijk van de labeltekstlengte - nu een vast
       tweekoloms-grid (`.detail-row`), elke waarde begint op dezelfde x-positie.
    9. **Knopkleuren naar functie**: tekst altijd wit, rand ongewijzigd, en het actieve
       segment krijgt nu een transparante kleurtint als achtergrond i.p.v. een vlakke
       donkere achtergrond - amber voor stoppen/pauzeren/uitschakelen (Thermostaat "Uit",
       Doorleren "Uit, bevriezen", Handmatige stand "Uit"), groen voor aanzetten (Doorleren
       "Aan"), blauw voor een gewone bediening/navigatie-keuze (ongewijzigd, was al zo), rood
       voor reset/wissen (`.chip-action.danger`, nu ook zonder hover al zichtbaar getint).
    Getest: node --check, testsuite (242 passed), live op 1530×940 en 375px mobiel.
    10. **Eigen grafiekperiode** (van/tot), naast 6u/12u/hele periode - binnen de al
        opgehaalde geschiedenis direct, anders eerst een bredere history-fetch (zelfde
        websocket-call als de bestaande 24u-ophaal).
    11. **Kader om Huis-tab Overzicht/Instellingen**: deze knoppenrij is een
        weergave-keuze (segmentknoppen), geen paneel-schakelaar, en krijgt daarom
        alsnog een eigen kader - zelfde klasse (`.card.blocks-frame`) als de
        panelen-schakelrij onder de ruimtekaart. Vastgelegd als onderscheid in
        richtlijnen-sectie 12.1.
    12. **`docs/dashboard-richtlijnen.md` sectie 12** (nieuw): alle vastgelegde
        ontwerpregels voor dit dev-paneel - kaderstructuur, koptitelstijl, kleurregel
        (CV=rood/elektra=amber), knopstijl/kleurlogica naar functie, iconen, label/
        waarde-rasters, 2-koloms indeling, inputs-in-kolom, één bewerkplek, geen
        verzonnen data, compacte kaarten, controle-breedtes, taal.
    13. **`docs/design/ui-status.md`** (nieuw): nulpunt-samenvatting van fase 0-4 +
        ronde 1-12, wat bewust anders is dan het oude paneel, wat openstaat, en het
        vervolg van het plan.
    14. **`docs/design/dashboard-audit.md`** (nieuw; verwijderd 23-12, staat in de git-geschiedenis): dubbelingen/inconsistenties-audit
        plus een toetsing van elke regel uit richtlijnen-sectie 12 tegen de huidige UI -
        zie dat document voor de bewuste beperking van de toetsing (geen nieuwe
        exhaustieve herhaling van elke losse controle, wel de bevindingen van deze en
        eerdere rondes samengelegd). De 3 eerder gestelde vragen zijn door de eigenaar
        beantwoord (zie punt 16 hieronder) en uit de docs gehaald.
    15. **Mergecheck met `develop`** (PR #110): één conflict (dit statusblok in
        CLAUDE.md zelf), lokaal opgelost, niet gepusht - de branch is schoon mergebaar.
    16. **De 3 auditvragen beantwoord door de eigenaar**: (a) Pauze/Gasten/Opslaan-
        achtige knoppen komen er nooit - dat was alleen een voorbeeld bij de kleurregel;
        verwijderd uit richtlijnen/audit/status-docs, de rest van de kleurregel (amber/
        groen/blauw/rood naar functie, zie sectie 12.4) blijft ongewijzigd. (b) Fase 5
        UI (module-opsplitsing van `vcc-panel.js`) was al op 2026-12-15 losgelaten (zie
        regel 348 hierboven) - dat is bevestigd, niet opnieuw losgelaten; de audit/
        status-docs zijn gecorrigeerd zodat ze dat niet per ongeluk als "nog open"
        herintroduceren. **Let op de naamsverwarring**: "fase 5" in dít (UI-)plan is de
        module-opsplitsing (vervallen); "fase 5" in het functionele ontwikkelplan is het
        CV-overzicht (afgerond, zie de status bovenaan dit bestand) - twee verschillende
        tellingen, niet met elkaar verwarren. (c) Ontbrekende backend-cijfers blijven
        een vervolgpunt, geen actie nu.
    Getest: node --check, testsuite (245 passed incl. PR #110's nieuwe tests), live op
    1530×940 en 375px mobiel.
  - **Ronde 5-7 (17 december 2026)**: na een lokale test-HA-herstart bleken enkele
    gemelde punten (Resetten in Optimalisatie, eigen grafiekperiode, Overzicht/
    Instellingen-kader, kraan-icoon, House-prioriteit-lege-ruimte) al opgelost maar nog
    gecachet in de browser - vastgelegd als workflow-regel (zie hieronder, "ook een
    HA-herstart vergen"). Echt nieuw gefixt: kraan-apparaatkaart vult nu mee met de
    warmtevraag (zelfde concept als de Eurom-kaart); alle koptitels consistent wit
    (`.card h3` was nog grijs); de Nu/Verwacht-komend-uur-statusblokken gecentreerd.
    De drie eerdere auditvragen zijn door de eigenaar beantwoord (zie hierboven, punt
    16 van ronde 4).
  - **Nulpunt vastgelegd**: zie `docs/design/ui-status.md` voor de volledige stand op
    16-17 december 2026 (geen tag gemaakt, niets gepusht).
  - **PR-beschrijving klaar**: `docs/design/pr-beschrijving-fase-4e.md` (verwijderd 23-12, staat in de git-geschiedenis; nieuw, 17
    december 2026) - per onderdeel, met testplan en een expliciete "wat deze PR niet
    doet"-sectie (geen cutover, geen release/tag, fase 5 losgelaten). Alleen gebruiken
    zodra de eigenaar akkoord geeft om te pushen/een PR te openen.
  - ✅ **Pariteit afgerond** (2026-12-17): de laatste 3 echte gaten gebouwd en live getest
    (Regelpad van de hele ruimte bij >1 kachel, de Overgeslagen-periodes-tabel, de
    "Integratie-instellingen openen"-knop) plus 2 tabelrijen gecorrigeerd die al gebouwd
    bleken (Regelpad-export, Geleerde waarden wissen) - zie `docs/design/dashboard-pariteit.md`.
    Nog 4 ❌-items over, alle al eerder bewust uitgesteld/lage prioriteit (instellingen-wizard,
    de ingrijpfactor-tabel, sensor toevoegen/verwijderen, toegankelijkheid van het
    ruimteplaatje) - geen daarvan blokkeert de cutover.
  - ✅ **Fase 7, de cutover** (2026-12-17): `panel.py` registreert nu alleen nog
    `vcc-panel-dev.js`, op de gewone "vcc"-sidebar-URL met titel "VCC" - geen aparte
    "VCC (nieuw)"-ingang meer. Het oude `vcc-panel.js` blijft in de repo als
    referentie/backup maar wordt niet meer geregistreerd/geladen. Volledige testsuite
    groen (245 passed); live getest in de lokale test-HA: één "VCC"-ingang in de sidebar,
    opent het herontworpen paneel op `/vcc`, geen JS-fouten.
  - ✅ **Stroom-instellingen gebouwd** (2026-12-21, na akkoord van de eigenaar): een eigen
    “Stroom”-sectie (vermogen op Hoog in Watt per kachel, terug-berekende Low/Medium-Watt
    getoond, ruimte-maximum vermogen, huis-maximum vermogen op de Huis-tab) in beide panelen
    (`vcc-panel-dev.js`, het live paneel na de cutover, en `vcc-panel.js` als referentie),
    backend via `power_high_watts`/`room_max_power_watts` (NumberEntity, 0 = geen grens) en
    `House.max_power_watts` via de bestaande `panel/set_house`-websocket. Getest in de
    test-HA (opslaan, herladen, NL+EN).
  - ✅ **Ruimte-maximum vermogen hoort bij de ruimte, niet bij het apparaat** (2026-12-21,
    na akkoord): `room_max_power_watts` zit niet meer bij de per-apparaat "Stroom"-kaart
    in `vcc-panel-dev.js` (wel nog bij `power_high_watts`, die blijft per kachel), maar in
    een losse ruimte-kaart die eenmaal per ruimte verschijnt (alleen als de ruimte een
    `backend_kind: "stage"`-apparaat heeft) en de waarde naar elk stage-apparaat in die
    ruimte wegschrijft (zelfde "schrijf naar elk lid"-patroon als `house_priority`).
    `vcc-panel.js` (referentie, niet actief) bewust niet aangepast.
  - ✅ **Vermogensveld voor niet-elektrische apparaten gefixt** (2026-12-21, door de eigenaar
    zelf gevonden): een thermostaatkraan (backend_kind `cv_zone`) kreeg ten onrechte
    `power_high_watts`/`room_max_power_watts`-velden. `number.py` maakt deze nu alleen nog
    aan voor `backend_kind == BACKEND_STAGE` (nieuwe pure `applicable_keys()`, eigen test
    `tests/test_number_power_fields.py`). Dezelfde controle leverde een tweede, verwante
    fout op: "Handmatige stand" bij Bediening toonde Laag/Midden/Hoog voor elk apparaat,
    ook voor cv_zone/setpoint - nu alleen bij `backend_kind: "stage"` (frontend-only, de
    backend-entiteit zelf hoeft niet te wijzigen omdat Uit al overal echt werkt).
  - ✅ **Huis-overzichttekening: gas/tapwater/stroom** (2026-12-21, op basis van het
    voorbeeld en de kleurentabel van de eigenaar - "een idee, niet een-op-een over te
    nemen"): elektra-leiding paars (`#8B5CF6`, vervangt geel), gasaansluiting-kaart solide
    amber en echt verbonden met de ketelkaart (leiding loopt onderlangs naar het midden
    van de ketel en gaat daar omhoog in), een eigen tapwater-aftakking (lichtblauw
    `#3B82F6`) ernaast. Ketelkaart heeft een infoblok in VCC's eigen stijl (OpenTherm
    Gateway-voorbeeld als inspiratie, geen letterlijke kopie): Status, Doel, Modulatie,
    Aanvoer, Retour, Tapwater.
  - ✅ **Huis-energiesensoren echt gekoppeld** (2026-12-21): `House`/`energy_snapshot()`
    kende de sensorvelden (`p1_power_sensor`, `gas_sensor`, `hot_water_flow_sensor`,
    `supply_temp_sensor`, `return_temp_sensor`) al sinds "Huis-energie stap 1-2", maar er
    was nog geen scherm om ze te koppelen. Nu: een "Huis-energiesensoren"-kaart bij
    Instellingen > Huis, `panel/house` en `panel/set_house` geven/accepteren ze plus een
    live `energy_snapshot()`, het ketel-infoblok en de gaskaart tonen de echte meting
    (in de eigen eenheid van de gekoppelde sensor, nooit aangenomen) i.p.v. "–", het
    Euroms-schema toont het echte P1-vermogen, en de CV-aanvoer/retourleidingen kleuren
    overal in het Huis-netwerk op de echte temperatuur - grijs zolang er geen
    sensor/meting is, niet de vaste rood/blauwe placeholderkleur. Geometrie ongewijzigd.
  - ✅ **Gasdebiet uit een cumulatieve meterstand afgeleid** (2026-12-21, door de
    eigenaar zelf rechtstreeks bevestigd - zijn testgasmeter bleek `state_class:
    total_increasing` met eenheid m³ te zijn, geen m³/h): `House._gas_rate()` leest
    `gas_sensor`'s eigen `state_class`; is die `total`/`total_increasing`, dan wordt het
    debiet afgeleid uit twee opeenvolgende metingen (nieuwe pure `core/gas_rate.py`,
    `derive_gas_rate_m3_per_hour`, met een ondergrens van 30s tussen metingen en afwijzing
    bij een meterreset/-wissel) - anders wordt de meting zoals voorheen direct vertrouwd.
    Eigen tests: `tests/test_gas_rate.py` + twee gevallen in `tests/test_house_energy.py`.
    Live geverifieerd in de test-HA (eerste call na herstart: geen meting, een latere
    `callWS` levert een echt afgeleid debiet).
  - ✅ **Gaskaart links van de ketelkaart, haakse CV-elleboog, kraan als eigen vakje**
    (2026-12-21/22, meerdere rondes op direct, herhaald verzoek van de eigenaar, met
    schetsen): de gasaansluiting-kaart staat links van de ketelkaart (gas komt recht de
    linkerkant van de ketel binnen, geen omweg meer); de CV-aanvoer/retour maakt binnen de
    ketelrij een rechte haakse hoek (omlaag, naar links, omlaag) in plaats van een schuin
    stuk, en komt daarna weer precies op dezelfde `riserX`/`riserGap` uit als elke andere
    rij - de rest van het Huis-netwerk (`buildRiserSegments`, elke floor-rij, elke
    ruimtekaart) is niet aangeraakt. Eerdere versies van deze elleboog hadden een echte
    bug (retour kreeg in het horizontale stuk een x- i.p.v. y-verschuiving, waardoor de
    lijnen bijna samenvielen) - gefixt, door de eigenaar zelf op een screenshot gezien en
    bevestigd dat het nu klopt. De kraan is geen los icoon meer maar een eigen
    "TAPWATER"-vakje rechts van de ketelkaart (zelfde kaartstijl als gas/ketel), met een
    herkenbaarder kraan-icoon (`_tapIcon()`, knop + gebogen tuit + druppel) en de echte
    data: debiet in de eenheid van de gekoppelde sensor, en het gas-aandeel voor tapwater
    uit `House.energy_snapshot().gas_split` ("–" zolang er geen meting is). De ketelkaart
    toont nu ook zijn eigen deel van die splitsing (Gas verwarmen). Klikken op de gas-,
    ketel- of tapwaterkaart opent HA's eigen more-info/geschiedenisvenster voor de
    bijbehorende sensor (gas en ketel delen bewust dezelfde sensor/trend, op verzoek van
    de eigenaar: "dat mag wel een en dezelfde view zijn").
  - ✱ **Nog open, wacht op ontwerp-input van de eigenaar** (2026-12-22): een dagtotaal in
    liters voor tapwater (opgeteld uit het debiet, over herstarten heen bewaard) en of de
    klik-naar-trend voor gas/ketel/tapwater een werkelijk gezamenlijke weergave moet worden
    (nu: per kaart HA's eigen more-info voor de bijbehorende sensor, wat voor gas/ketel al
    dezelfde sensor/view is). De eigenaar komt hier zelf nog op terug - niet bouwen voor
    dat concrete ontwerp er is.
  - ✱ **Route naar v1.0 vastgelegd (2026-12-22)** in het bouwplan-artifact "VCC UI-ontwerp (fase
    4e): gefaseerd bouwplan" (zelfde artifact, herschreven): stap 1 snelle correcties (elleboog
    bij de ketel krijgt dezelfde aanvoer/retour-afstand als de aftakkingen naar de ruimtes, 8 px
    i.p.v. 16; laatst gekozen ruimte/Huis onthouden, anders Huis - nu altijd `_rooms[0]`; laatst
    gekozen panelen onthouden, anders geen - nu standaard Bediening+Regelpad; Huis werkt als een
    ruimte: basisoverzicht + knoppenrij met panelen i.p.v. Overzicht/Instellingen), stap 2
    ontwerp ketel/SAT/tapwater/gas/klikgedrag samen met de eigenaar vastleggen (voorstellen +
    open vragen staan in het plan - niet bouwen voordat de eigenaar heeft gekozen), stap 3
    sensoren koppelen met suggesties op apparaatklasse/eenheid en de generieke OpenTherm
    Gateway-naamopbouw + mock-OTGW-entiteiten in de test-HA (verzonnen apparaatnaam, nooit de
    echte namen van de eigenaar), stap 4 kaarten bouwen, stap 5 klikgedrag, stap 6 release
    (checklist, NL/EN, docs, merge-check, test in de echte HA, push/PR/beta/tag na akkoord).
    De vaste ontwerp-checklist in dat plan is bijgewerkt naar de stand van 22 december.
    Besluiten van de eigenaar (22-12, als reactie in het plan): onthouden per browser
    (localStorage), één knoppenkeuze voor alle ruimtes + een aparte voor Huis; ketel- en
    tapwaterkaart akkoord, gasverdeling CV/tapwater op de ketelkaart, liters tapwater
    vandaag op de tapwaterkaart (in v1.0); klikgedrag akkoord; v1.0 toont OpenTherm
    Gateway/SAT alleen (1-op-1), daarna de Eurom-regeling valideren, CV-kranen pas na v1.0.
  - ✅ **Stap 1 van de route naar v1.0** (2026-12-22): elleboog bij de ketel gebruikt nu
    dezelfde aanvoer/retour-afstand als de aftakkingen (`branchGap` = 8, gedeeld in
    `_houseNetwork`); laatste keuze onthouden via localStorage (`vcc-panel.prefs.v1`:
    view, room, roomBlocks, houseBlocks), zonder keuze opent Huis en staat er niets open;
    Huis = basisoverzicht (`_houseBasis`: Stroom - P1 nu vs huismaximum - en Aandacht)
    + knoppenrij Netwerk/Instellingen (`data-house-block`, eigen set
    `_openHouseBlocks`), de oude Overzicht/Instellingen-keuze (`_houseSubView`) is weg.
    Bijgevonden: de detailkaart van een ruimte haalde panel/state alleen op als een
    paneel open stond - nu altijd. 291 tests geslaagd; live getest op 1530x940, 1280x800,
    375. Let op bij live testen zonder HA-herstart: de browser houdt de oude module vast
    op dezelfde `?v=`-URL; `fetch(url, {cache: "reload"})` + herladen ververst hem.
    Eerstvolgende stap: stap 3 (sensoren koppelen met suggesties + mock-OTGW in de
    test-HA), dan stap 4. (De open vragen uit het plan, V1-V4, zijn inmiddels beantwoord.)
  - ◐ **Stap 3, eerste deel** (2026-12-22): elke sensorkeuze in het paneel gebruikt nu één
    gedeelde set regels, `frontend/vcc-sensors.js` (`rankEntities`, pure module, getest in
    `tests/js/test_vcc_sensors.mjs`, draaien met `~/.local/node/bin/node`; CI draait de
    JS-tests niet, dus lokaal draaien): past = domein + device_class (zelfde filter als de
    config-schermen via HA's EntitySelector, dus paneel en config flow tonen standaard
    hetzelfde); rangorde via de translation_key van de integratie (bv. opentherm_gw's
    `return_water_temperature`), een algemeen naamfragment, en het platform alleen als
    tiebreaker (SAT heeft veel temperatuursensoren - live gezien). Nooit een echte
    entity-id. VCC's eigen entiteiten worden nooit aangeboden (zou zichzelf voeden). Altijd
    "Toon alle sensoren…" voor een sensor zonder device_class; de huidige keuze blijft altijd
    zichtbaar. Nieuw huis-veld `water_meter_sensor` (bouwplan V2; backend + test; leeg = VCC
    telt straks zelf op uit het debiet). `vcc-sensors.js` zit in de cache-hash van panel.py.
    292 pytest + 9 JS-tests geslaagd.
  - ✅ **Stap 3, tweede deel** (2026-12-22): mock-OpenTherm Gateway in de test-HA
    (`config_template/input_number.yaml` + `template.yaml`, apparaatnaam "Demo ketel",
    echte opentherm_gw-eindnamen: boiler flow/return water temperature, hot water flow rate,
    burner operation hours; aanvoer/retour/debiet via `input_number.mock_otgw_*`). Na een
    herstart van de test-HA (backup eerst in `.local_ha/backups/`) live gecontroleerd: de
    voorstellen kiezen precies deze drie sensoren, watermeter opslaan/lezen/wissen werkt,
    en met aanvoer/retour gekoppeld kleurt de CV-leiding rood/blauw. De mocks zijn template-
    sensoren, dus zonder opentherm_gw-registersleutel: live is alleen het naamdeel getest,
    de registersleutel-route zit in de JS-tests. Stap 3 is daarmee klaar, op één restpunt
    na: dezelfde regels voor de kamersensoren zodra die in het nieuwe paneel te kiezen zijn.
    Eerstvolgende stap: stap 4 (panelen Ketel en SAT, SAT-deel per ruimte, tapwaterkaart
    met de eigen VCC-sensor "Tapwater vandaag", Grafieken).
  - ◐ **Stap 4a, paneel Ketel** (2026-12-22): Huis-knoppenrij is nu Netwerk / Ketel /
    Instellingen. `_houseBoilerPanel()` toont, alleen lezen, Nu (status: storing > tapwater >
    CV > brander aan > rust, vlam, modulatie, aanvoer, retour, ΔT) en Ketel (waterdruk,
    branduren, storing); leest direct uit hass.states, "–" als niets gekoppeld of
    onbeschikbaar. Backend: `house.boiler` (dict, velden in `house.BOILER_FIELDS`: flame,
    ch_active, dhw_active, fault, modulation, pressure, burner_hours), via
    `panel/set_house {"boiler": {veld: entity_id|null}}` per veld te zetten/wissen.
    Koppelkaart "Ketel (OpenTherm Gateway)" bij Instellingen, met de gedeelde regels
    (`boiler_*` in vcc-sensors.js; modulatie past op eenheid "%", want opentherm_gw geeft
    die geen device_class). Mock-OTGW uitgebreid met vlam/CV/tapwater/storing
    (binary_sensor) en modulatie/waterdruk (`input_number.mock_otgw_modulation`).
    Ook: na "Toon alle sensoren…" krijgt de nieuwe lijst focus en probeert `showPicker()`
    hem open te klappen (live niet zichtbaar te maken in het browservenster; de eigenaar
    controleert dat). 294 pytest + 11 JS-tests; live getest op desktop en mobiel 375.
    Volgende in stap 4: paneel SAT (huis), SAT-deel per ruimte, tapwaterkaart + eigen
    sensor "Tapwater vandaag", Grafieken.
  - ◐ **Stap 4b, SAT** (2026-12-22): nieuw huis-veld `sat_climate` (climate.*, kaart
    "SAT-regeling" bij Instellingen; regel herkent SAT op zijn eigen attributen
    `heating_curve`/`room_errors`). Huis-knoppenrij: Netwerk / Ketel / SAT / Instellingen.
    `_houseSatPanel()`: Regeling (status, gevraagd en echt ketel-setpoint, stooklijn,
    buiten volgens SAT, modulatie) en Bijzonderheden (ruimtes die vragen x/y, kranen open,
    PWM, vorstbeveiliging, geblokkeerd door). `_roomSatPanel(room)`: knop "SAT" alleen bij
    een ruimte met een cv_zone-apparaat (een ruimte met alleen een Eurom of de
    CV-thermostaat heeft niets dat SAT kent); per zone (SAT sleutelt `room_errors`/
    `room_temperatures` op VCC's eigen cv_zone-climate, kranen die één zone delen worden
    één regel met beide namen) temperatuur volgens SAT en "vraagt warmte"; rechts het
    huisdeel. Ontbrekend attribuut = "–". 295 pytest + 12 JS-tests; live getest op
    desktop en mobiel 375. Volgende in stap 4: tapwaterkaart + eigen sensor "Tapwater
    vandaag", daarna Grafieken.
  - ✅ **Stap 4c + review (2026-12-22)**: dagteller "Tapwater vandaag" (`core/hot_water.py`;
    watermeter exact, anders opgeteld uit het debiet met een "onvolledig"-markering bij een gat;
    bewaard in de House-store; HA-sensor onder het apparaat "VCC Huis", gehost door de eerste
    entry die opstart, `sensor.HOT_WATER_HOST`), paneel Tapwater op Huis, SAT-knop in elke
    ruimte, en een CV-kraan/-thermostaat toont bij Instellingen alleen ingrijpfactor en
    ruimteprioriteit (`STAGE_ONLY_KEYS`). Review vóór het pushen: `House.allocate()` deed nog de
    oude ketelverdeling (botste met Beslissing 10 en raakte via `learning.py` ook de Eurom-stand)
    - uitgezet, geeft de vraag nu ongewijzigd door. 302 pytest + 18 JS-tests groen.
  - ✅ **PR #114** (develop, na #111) gemerged op 2026-12-22 (squash; CI viel eerst om door
    habluetooth 10 - `requirements_test.txt` zet die nu onder 10).
  - ✅ **Stap 4d (2026-12-22, vervolg-PR vanaf develop, branch `claude/vcc-huis-grafieken`)**:
    paneel Grafieken op Huis (`vcc-house-charts.js`, pure + geteste reeksen: buiten + vraag per
    ruimte, P1 + gas m³/h, ketel, tapwater). Op verzoek van de eigenaar: knoppenrij Huis is nu
    Netwerk, Grafieken, CV (Ketel + SAT samen), Tapwater, Elektrische verwarming (elke Eurom:
    stand, geschat vermogen, grenzen, terugschakelvolgorde), Instellingen; basisoverzicht heeft
    Gas (nu, vandaag uit de meterstand van middernacht, verdeling CV/tapwater) en "Stroom" heet
    overal "Elektrische verwarming". Onthouden "ketel"/"sat" opent CV.
    PR #115 (CI groen, wacht op merge door de eigenaar).
  - ✅ **Stap 5, klikgedrag (2026-12-22, PR #117, gestapeld op #115, branch
    `claude/vcc-klikgedrag`)**: ketel-, tapwater- en gaskaart en de huisbalk (CV, Elektrische
    verwarming, Buiten) openen hun paneel op Huis en scrollen erheen (`_openHouseTarget`); de
    ketelkaart opende per ongeluk de gasmeter. CV en Tapwater: trend van 24 uur (zelfde
    definitie als Grafieken, `_houseChartDefs`) en knoppen "Open in Home Assistant"
    (`data-more-info`). Ketelkaart toont de echte modulatie. Plus: geen "stand" bij een kraan,
    telefoonbalk als raster van twee kolommen.
  - ✅ **README en merkneutraal (PR #118, gestapeld op #117, branch `claude/vcc-merkneutraal`)**:
    README beschrijft het nieuwe paneel (nieuwe screenshots, demodata), `docs/documentation/
    panel.md` ook; Regelpad/status-teksten zeggen "heater"; `VirtualClimateConfigFlow`.
    Bewust Eurom gebleven: `eurom.py`, `eurom_reading`, `LEGACY_DOMAINS`, de configflow-keuze.
  - Gestapelde PR's: merge in volgorde #115 → #117 → #118. Na elke merge zet Claude de
    volgende op `develop` (`git rebase --onto origin/develop <oude basis>`), want een squash-merge
    laat de oude basis-commits achter.
  - ✱ Volgende stap: de test in de eigen HA met de echte OpenTherm Gateway en SAT (eigenaar),
    daarna een beta (0.10.0b1). Vóór fase 6: ontwerpen wie de kranen aanstuurt (VCC's
    CV-zone-backend of SAT, niet allebei).
  - **Werkwijze-afspraak** (herbevestigd 2026-12-15, stond eerder al in het ontwerpdocument maar
    was hier niet terug te vinden): bij elke fase een status-checklist bijhouden (zoals hierboven),
    dit bestand na elke fase bijwerken met de status en de eerstvolgende stap, en pas een PR openen
    zodra er na een goedgekeurde fase ook echt gepusht mag worden van de owner.
- Home Assistant integration `virtual_climate_controller` (VCC). Pull requests go to `develop`.
- **Tests need Python ≥3.14.2** (`pytest-homeassistant`'s requirement). If the sandbox's own
  `python3` is older, run `scripts/setup-tests.sh` once (uses `uv` to install Python 3.14 and a
  `.venv`), then run tests with `.venv/bin/python -m pytest -q`. Don't skip this and fall back to
  guessing at test outcomes from reading the code - it has caused real bugs to merge unnoticed.
- **Always run the tests before pushing**, and don't merge, or ask to be merged, while CI is red.
  A failing local run (or one you could not actually run) is not something to push past "for now."
- **UI changes** (the VCC sidebar panel, a dashboard, Settings): try them in the local test Home
  Assistant, not the owner's own. `scripts/local_ha/setup_local_ha.sh` (once) and
  `scripts/local_ha/start_local_ha.sh`; see [docs/LOCAL_HA.md](docs/LOCAL_HA.md). It covers a mock
  heater and mock sensors, an admin user and a non-admin user, but not multi-day heat-up behavior
  (H14, H15, H29 and the like) - that still needs the owner's own exports and the hardware
  checklist in [docs/TESTING.md](docs/TESTING.md).
- **Local test Home Assistant** (`scripts/local_ha/`, config template + mocks; the owner runs the actual
  instance in WSL at `~/ha-virtual-climate-controller`, admin/localtest123, port 8123):
  - Start/stop: `scripts/local_ha/start_local_ha.sh` (foreground; keep it alive across tool calls with
    `run_in_background: true`, not shell backgrounding tricks - those die when the wrapping call returns).
    Setup once with `scripts/local_ha/setup_local_ha.sh`. See [docs/LOCAL_HA.md](docs/LOCAL_HA.md).
  - Backup/restore: `.local_ha/backups/` (gitignored) holds `.storage` tarballs and
    `restore_ha_storage.sh`. Back up before a change that could disturb the owner's own SHC/SAT/VCC
    setup in there; it's the only copy of that local config.
  - Mocks and rooms: 7 rooms (Woonkamer, Keuken, Bijkeuken, Hal, Logeerkamer, Douche, Slaapkamer), a mock
    Eurom, a mock CV-thermostaat, and one mock radiator valve per room (two in Woonkamer). Each valve's
    own reading is adjustable via `input_number.mock_room_temp_<room>` (and `_woonkamer_1`/`_2`), wired by
    `automation.yaml` through `mock_setpoint_thermostat.set_current_temperature` - that service method
    must stay `async def` (HA raises a thread-safety error otherwise). `scripts/local_ha/run_scenarios.py`
    drives the standard scenarios (cold house, one cold room, frost, near target) and reports a table.
  - SAT (Alexwijn/SAT, HACS) is installed for the room→boiler chain: VCC's cv_zone entities are SAT's
    rooms, `climate.mock_cv_thermostaat` is the design's fallback thermostat (not actively driven by
    VCC/SAT - see `docs/design/cv-ketelsturing-opentherm.md`), so it staying `off` while SAT heats is
    expected, not a bug.
  - Known pitfalls: SAT's own control loop settles over tens of seconds, so a scenario snapshot taken
    right after changing inputs can still show the previous state. Forcing a valve's reading with a big
    jump gets dampened by VCC's lead-corrected estimate (`heater_minus_lead`) - expected noise rejection,
    not a bug.
  - **Dev-panel JS/CSS edits also need a restart, not just Python ones** (found 2026-12-16): the
    dev panel's module URL (`vcc-panel-dev.js?v=<hash>`) is registered once when the integration
    sets up, and the browser caches by that exact URL - editing the JS file changes what's on disk
    immediately, but the running HA keeps serving the *old* URL (same hash) until it restarts, so a
    plain browser hard refresh (Ctrl+Shift+R) is not enough and can look like the fix "didn't take".
    Restart `scripts/local_ha/start_local_ha.sh` after any `vcc-panel-dev.js` edit before judging it
    live, the same as for a `panel_data.py` change.
  - Workflow: build and test everything here first; push only after the owner says so. Release policy:
    `develop` → beta pre-releases → a release tag, never a direct push to `main`.
- **Sidebar panel** (`custom_components/virtual_climate_controller/frontend/vcc-panel.js`): follow [docs/dashboard-richtlijnen.md](docs/dashboard-richtlijnen.md) for every change to the panel (navigation, cards, plain-language explanation, charts, colours, wording, per-heater data, NL/EN, never removing existing features).
- **No personal data**: screenshots, docs and demos use made-up demo data only.
- **Never put the owner's name anywhere in git** (commits, PR titles/descriptions, code, docs,
  test data, releases). Write "the owner" instead, and leave out a "Requested by ..." line.
- **Real measurements as test data**: the panel's Regelpad "Exporteren" button (`vcc-panel.js`)
  downloads `{heater, exported, state, records}` with every decision (Eurom reading, room
  estimate, outdoor temperature, stage, forecast, lead, warnings) and a timestamp. That export is
  normally complete enough on its own for a scenario (cold start, a setpoint jump, calibration,
  sensor dropout, a flickering reading): ask the person for it instead of reading HA live, and
  only read HA when something the export does not carry is genuinely needed.
  - Before anything from it goes into the repo, strip or genericize: `heater.name`,
    `heater.source`, `heater.source_name`, `heater.climate`, `heater.climate_name`,
    `heater.devices`, `heater.area_id`, `heater.entry_id`, and `state.outdoor.source` (a weather
    entity can name a real location). The numeric series (readings, room estimate, outdoor
    temperature, stage, forecast) are not personal and stay as they are.
  - Store a kept scenario as `tests/data/<scenario>_<date>.json`, the sanitized export itself
    (or the relevant slice of its `records`), plus a one-line note of what it's for. Add a
    matching `tests/data/<scenario>_<date>_commands.json` golden file only when the point is to
    pin VCC's resulting behavior (as `tests/test_replay.py` already does for one day).
  - Claude decides whether a given capture is worth keeping and for what - a regression-pinning
    replay test, a core-logic edge case independent of Home Assistant, or future tuning of the
    learning/forecast model - not every session's data is worth adding.
  - A derived/summarized form (chosen fields, renamed, not the raw export) is fine too - mark it
    with a `"format"` field (e.g. `"derived_samples_v1"`) so it is never mistaken for the export
    itself.
  - `tests/test_data_captures.py` smoke-tests every kept capture in `tests/data/` (parses, has a
    `format`/`note`, every `anomalies` entry has a label and reason, indexes in range) - not a
    replay/regression test, just enough so a kept file can't silently rot or go unused. Add a new
    capture's filename to that test's list too, even when it isn't worth a full replay test.
  - **Validate before it goes in**: scan the series for a jump or dip that heating behavior
    (stage, target, outdoor) doesn't explain, and give each one an `anomalies` entry rather than
    letting it pass as unremarked normal data:
    `{"sample_index": <int or [start, end]>, "label": "<category>", "reason": "<one sentence,
    what was seen and why that category>"}`. Reuse a label where it fits
    (`model_artifact_lead_buildup`, `sensor_fault_flicker`, `external_disturbance_suspected` - an
    open door/window, sun on the sensor - `unexplained` when the cause genuinely isn't clear);
    add a new one when none fits. No unexplained jump goes in silently.
  - A clear, already-known category (like the lead-buildup dip): label it directly, and still
    tell the person briefly what was found. An anomaly that doesn't clearly fit an existing label,
    or that Claude is unsure how to classify: summarize it to the person and ask their judgment
    before it is locked in as a label/testdata - don't guess a category for something genuinely
    ambiguous.
