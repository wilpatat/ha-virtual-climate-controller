# VCC-paneel: stand 23 december 2026

Alle stappen uit het bouwplan tot en met 6d zijn gebouwd. Wat er in de open PR's naar `develop`
staat (samen de inhoud van de eerste beta, 0.10.0b1):

- **#121, leren en regelpad:** geen "geen warmte nodig" meer leren op een vorstdoel, eenmalig
  opruimen van ruimtes die alleen nullen leerden, het regelpad half zo groot; simulatie van twee
  huizen (`tests/test_house_simulation.py`).
- **#123, vermogensgrens:** de grens geldt ook in de lerende regeling, geen dubbel budget meer,
  en stap 6b: de P1-meting telt de rest van het huis mee (vasthouden 5 minuten, terugval bij een
  oude meting, marge bij opschakelen, de vertraging van de meter na terugschakelen); de reden
  staat op de kachelkaart, in de tab Elektrische verwarming en in het regelpad.
- **#122, wizard en systeem:** de wizard (toevoegen, wijzigen, verwijderen), systeembackup, CV
  verbergen zonder CV; stap 6c (ingrijpfactor-tabel, kamersensoren toevoegen en verwijderen in
  het paneel, toetsenbord en schermlezer bij de ruimtekaarten) en stap 6d (één kleurenset in
  `vcc-colors.js`, ringen in de ruimtelijst, statusstip, knoppen met icoon, korte uitlegregels);
  CI draait nu ook de JS-tests.
- **Nog open vóór de beta:** de test in de eigen HA (OpenTherm Gateway en SAT alleen lezen, de
  kachelregeling opnieuw valideren, de P1-grens met de echte meter), en de vragen aan de
  eigenaar die in de chat en het bouwplan staan.

Hieronder de stand van 22 december, ongewijzigd.

# VCC-paneel: stand 22 december 2026

## Sinds het nulpunt (16 december) en #111

- **Behaald uit het vervolgplan hieronder:** pariteit met `vcc-panel.js` afgerond (de laatste
  stukken op 17 december), de cutover (fase 7, 17 december: dit is nu het enige paneel), en
  punt 2, de Huis-pagina met energie: P1, gas, tapwater, aanvoer/retour, de gasopsplitsing.
- **Nieuw bijgekomen** (niet in het oorspronkelijke plan): Huis als basisoverzicht met een
  knoppenrij (Netwerk, Ketel, SAT, Tapwater, Instellingen), de stroombegrenzing voor Euroms,
  de panelen Ketel en SAT (alleen lezen) en een SAT-deel per ruimte, de dagteller "Tapwater
  vandaag", en gedeelde regels voor alle sensorkeuzes (`vcc-sensors.js`).
- **Onderweg veranderd:** House-prioriteit betekent sinds Beslissing 10 (21 december) alleen nog
  de terugschakelvolgorde van Euroms. De oude ketelverdeling stond nog in `House.allocate()` en
  is bij de review op 22 december uitgezet. De kranen worden later direct aan SAT gekoppeld, in
  plaats van dat VCC zelf een ketelsetpoint bepaalt.
- **Daarna gebouwd (22 december, PR #115, #117, #118):** Grafieken op de Huis-pagina, de tabs
  CV (Ketel + SAT) en Elektrische verwarming, Gas in het basisoverzicht, merkneutrale teksten,
  het klikgedrag van de kaarten (een kaart opent zijn paneel, met een trend en knoppen naar de
  ruwe sensoren) en een README die het nieuwe paneel beschrijft. Daarmee zijn stap 4 en 5 van
  de route naar v1.0 gebouwd.
- **Nog na te kijken:** de test in de eigen HA met de echte OpenTherm Gateway en SAT; en vóór
  fase 6 wie de kranen aanstuurt (VCC's CV-zone-backend of SAT, niet allebei).

Hieronder het oorspronkelijke nulpunt van 16 december, ongewijzigd.

# VCC-paneel: nulpunt 16 december 2026

Een momentopname van de stand van het dev-paneel-herontwerp (fase 4e,
`vcc-panel-dev.js` + `vcc-pipes.js`, branch `claude/vcc-ui-phase0-dev-panel`), zodat
niet elke keer het hele git-log en alle ronde-notities herlezen hoeven te worden om
te weten waar dit staat. Zie `docs/design/dashboard-pariteit.md` voor de gedetailleerde
pariteitsinventaris per onderdeel en `docs/dashboard-richtlijnen.md` sectie 12 voor de
vastgelegde ontwerpregels waar dit paneel tegen getoetst wordt.

## Wat er staat

**Fase 0-4** (schermstructuur): een lege shell, de ruimtelijst per verdieping met
ruimte-detail, het Huis-overzicht (CV-ketelkaart, aanvoer/retour-hoofdleiding,
inklapbare verdiepingen), de ruimte-detailkaart (basisinfo altijd zichtbaar + knoppenrij
i.p.v. losse uitklapkoppen) en de apparaatkaarten per `backend_kind`
(stage/setpoint/cv_zone).

**Ronde 1-12** (losse verbeterrondes na fase 4, chronologisch, kort):
1-6. Eerdere rondes (vóór dit document bestond, zie git-log/CLAUDE.md-geschiedenis voor
  het volledige verloop): Grafieken als eigen kaart i.p.v. achter een knop, de
  huidige zes-panelen-structuur (Bediening/Regelpad/Grafieken/Optimalisatie/Sensoren/
  Instellingen) in vaste volgorde i.p.v. een dialoogvenster, en de eerste losse
  styling-iteraties.
7. Popups teruggedraaid naar vensters-onder-de-rij (expliciet verzoek: "geen popups").
8. 2-koloms indeling voor instellingen/velden; room/house-priority-scheiding.
9-10. Diverse pariteit- en stijl-correcties; Grafieken-stap B/C.
11. Eerste grote kader-/kleurronde: totaalkader + kader-in-kader, periode-knoppen
  (6u/12u/hele periode) bij grafieken, Bediening/Regelpad/Sensoren per apparaat als
  vol-breedte blok met interne 2 kolommen, levendiger kleurenpalet, CV=rood/
  elektra=amber-consistentie, detailkaart-opschoning met echte sensordata.
12. Grootste ronde tot nu toe: een echte kleurbug (rode CV-vlam bij elektrisch-alleen
  verwarmen) gefixt met een nieuw, correct backend-veld (`heating_on`); knopstijl
  herzien naar wit-tekst + transparante kleurtint i.p.v. volle vulling, met een
  functie-kleurlogica (amber=stop, groen=aan, blauw=bediening, rood=reset); Huis-tab
  (Overzicht én Instellingen) in hetzelfde totaalkader als de ruimtepagina, inclusief
  een kader om de Overzicht/Instellingen-segmentknoppen zelf; een hoofdkaart-bug
  (vaste 320px-hoogte, leftover van een oudere layout) gefixt; invoervelden die buiten
  hun kader staken en een House-prioriteit-lijst met het veld ver van het label beide
  gefixt; statuswaarden-uitlijning naar een vast grid i.p.v. tekstlengte-afhankelijk
  centreren; echte data-reset (Leren/Kalibratie wissen) aangesloten op bestaande,
  tot dan toe ongebruikte backend-calls; een eigen grafiekperiode (van/tot) toegevoegd.

## Ruimte bepaalt, apparaat vertaalt - gecontroleerd in de backend

Gecontroleerd tegen het functionele ontwikkelplan (ruimte-model/CV-overzicht): de
ruimte bepaalt de gedeelde 0-100%-vraag en het doel, elk apparaat vertaalt dat naar
zijn eigen gedrag (fase 4c/4d). `house_priority` is, net als `room_priority` en
`demand_percent`, een "één spreekt voor de ruimte"-waarde: `Room.house_priority`
(room.py) leest altijd alleen het **eerste** apparaat van de ruimte, en
`panel_data.py`'s `house_priority_entry_id` (de entry die de UI beschrijft) is
diezelfde eerste controller - de dev-paneel-UI schrijft dus naar precies het apparaat
waar de backend ook naar kijkt, geen overschrijf-risico vanuit dit paneel. Het
dev-paneel toont bewust **één rij per ruimte** (niet één per apparaat) voor
house_priority, wat hiermee overeenkomt.

Eén genuanceerd punt, niet een bug in dit paneel maar het is de moeite waard het
hier vast te leggen: `house_priority` bestaat ook als losse HA number-entiteit per
apparaat (`number.py`, elke controller/entry krijgt er één). Wie zo'n entiteit van
een *tweede* apparaat in dezelfde ruimte rechtstreeks via HA's eigen Instellingen-UI
verandert (buiten dit paneel om), ziet geen effect - `Room.house_priority` leest
alleen het eerste apparaat. Dat is een bestaand, bewust backend-ontwerp uit fase 4d
("room_priority"'s eigen beschrijving noemt dezelfde regel al voor zijn eigen geval),
geen iets dat dit UI-werk kan of moet "oplossen" - vermeld hier zodat het niet als
verrassing geldt.

Het Huis-netwerk-schema (CV/Euroms-kaart op de Huis-tab) is een **weergave** van de
huidige stand, geen eigen logica - het leest dezelfde `panel/rooms`/`panel/house`-data
als de rest van het paneel en berekent zelf niets; het is dus ook de juiste plek om
straks de huislaag (fase 4d's House.allocate(), als die verder uitgebreid wordt) zonder
UI-wijziging te blijven tonen.

## Wat bewust anders is dan het oude paneel (`vcc-panel.js`)

Met uitdrukkelijk akkoord van de eigenaar (2026-12-15), **alleen voor dit dev-paneel**:
- De SHC-koppeling-tab vervalt (geen meerwaarde).
- Binnen Regelpad vervallen de uitklapbare "Rekenpad nu"-laagweergave en de
  Beslissingen-tijdlijn; de Stap B-samenvatting (gevraagd%/stand + laatste keuze) is
  hier dé Regelpad-weergave. Grafieken en geleerde data blijven wel volledig behouden.
- Het kleurenpalet is bewuster levendiger gemaakt (ronde 11) dan richtlijnen-sectie 6's
  oorspronkelijke paragraaf voor het oude paneel - zie richtlijnen-sectie 12.3 voor de
  nieuwe, voor dit paneel geldende kleurregel.
- De knopstijl (wit tekst + transparante kleurtint, functie-kleurlogica) is nieuw
  bedacht voor dit paneel, niet overgenomen uit het oude.
- Kaderstructuur (totaalkader, kader-in-kader) bestaat niet in het oude paneel.

## Wat openstaat

**Pariteit (zie dashboard-pariteit.md voor de volledige lijst) - bekend beperkt/ontbrekend:**
- Backend-cijfers die het oude paneel ook niet had en die hier dus ook ontbreken, niet
  verzonnen: "verwarmingstijd vandaag", "vraagt warmte sinds [tijdstip]",
  "stookseizoen"-achtige cumulatieve tellers. Zou een nieuw backend-veld vergen
  (`panel_data.py`) voordat de UI het kan tonen - apart op te pakken zodra er behoefte
  aan is (besluit van de eigenaar), niet aangepakt in deze ronde.

**Let op de naamsverwarring tussen twee "fase 5"-tellingen** (uit elkaar gehaald na een
vraag van de eigenaar): "fase 5" in dít UI-plan (fase 4e) zou de module-opsplitsing van
`vcc-panel.js` zelf zijn geweest - die **vervalt definitief** (al op 2026-12-15 losgelaten,
zie CLAUDE.md, opnieuw bevestigd: het oude paneel wordt straks niet meer relevant zodra de
cutover gebeurt, dus geen aparte opsplitsing meer nodig). "Fase 5" in het *functionele*
ontwikkelplan (ruimte-model/CV-overzicht) is iets anders en is al afgerond (zie de status
bovenaan CLAUDE.md) - dit document gaat alleen over het eerste.

De drie genummerde audit-vragen uit de dashboard-audit (`docs/design/dashboard-audit.md`, verwijderd 23-12, staat in de git-geschiedenis) zijn inmiddels door
de eigenaar beantwoord (zie dat document en CLAUDE.md's statuslog).

## Vervolg van het plan (bijgewerkt 2026-12-17)

1. ~~Pariteit met `vcc-panel.js` afronden~~ - **afgerond (2026-12-17)**: de laatste 3 echte
   gaten gebouwd en live getest (Regelpad van de hele ruimte bij >1 kachel, de
   Overgeslagen-periodes-tabel, de "Integratie-instellingen openen"-knop), plus 2
   tabelrijen gecorrigeerd die al gebouwd bleken (Regelpad-export, Geleerde waarden
   wissen). Nog 4 ❌-items over, alle al eerder bewust uitgesteld/lage prioriteit - zie
   `docs/design/dashboard-pariteit.md`.
2. ~~Pas na expliciet akkoord van de eigenaar: fase 6 ... en pas daarna fase 7, de
   cutover~~ - **op expliciet akkoord van de eigenaar (2026-12-17) vervroegd**: de
   cutover (fase 7) is nu al gedaan, vooruitlopend op fase 6 (OpenTherm/SAT op echte
   hardware blijft een apart, nog niet opgepakt ontwerpspoor - zie
   `docs/design/cv-ketelsturing-opentherm.md`). `panel.py` registreert alleen nog
   `vcc-panel-dev.js` op de "vcc"-URL; het oude `vcc-panel.js` blijft in de repo als
   referentie/backup. Volledige testsuite groen (245 passed), live getest in de lokale
   test-HA.
3. Volgende stap: Huis-energie (gas/elektra), zodra daar backend-data voor is - nu nog
   niet gebouwd. Daarna pas fase 6 (OpenTherm/SAT op echte hardware), na een eigen
   akkoord van de eigenaar.

Alles staat lokaal gecommit op `claude/vcc-ui-phase0-dev-panel`; geen git-tag, niets
gepusht. Dit document markeerde oorspronkelijk de stand op 16 december 2026, en is op
17 december bijgewerkt na de cutover-ronde.
