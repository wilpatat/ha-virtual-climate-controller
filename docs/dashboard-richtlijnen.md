# Dashboard-richtlijnen (VCC-paneel)

Regels voor elke wijziging aan het zijpaneel. Sinds de cutover (2026-12-17) is het live paneel `frontend/vcc-panel-dev.js` (sidebar "VCC", zie `panel.py`); `vcc-panel.js` staat alleen nog als referentie. Zo blijft het paneel overal hetzelfde. Wijk je ervan af, zeg dan in de PR waarom.

![Overzicht met ruimtebalk en het plaatje van de woonkamer](images/panel-overzicht.png)

## 1. Navigatie
- **Ruimtebalk bovenaan (oud paneel).** Elke Home Assistant-ruimte met een kachel is een knop met naam, gemiddelde kamertemperatuur, standen en het aantal kachels. Eén klik wisselt van ruimte; de keuze wordt onthouden. *Dev-paneel (controle 24-12):* de ruimtelijst staat links, als kaartje per ruimte met wijzerplaat, naam, doel en vraag%; er is geen sticky balk bovenaan.
- De ruimte van een kachel is de ruimte van het VCC-apparaat, anders die van de kachel. Wijzigen kan in *Bediening → Ruimte* (zet de ruimte van het VCC-apparaat, net als *Apparaten* in HA; *Bediening → Ruimte* is in het dev-paneel niet teruggevonden). Kachels zonder ruimte staan onder *Zonder ruimte*, achteraan (dit staat in het dev-paneel als optiegroep in de instellingen).
- **Tabbladen onder de balk** blijven (oud paneel): Overzicht, Regelpad, Optimalisatie, Sensoren, Instellingen, SHC-koppeling. Elk tabblad toont alleen de kachels van de gekozen ruimte, elk als inklapbaar blok. *Dev-paneel:* de tabs zijn er niet; per ruimte zijn er knoppen (Bediening, Regelpad, SAT, Grafieken, Optimalisatie, Sensoren, Instellingen) die een paneel openen. De SHC-koppeling is vervallen (zie §10).
- (Oud paneel) Geen terugknop nodig: de balk is altijd zichtbaar (sticky). Het dev-paneel heeft geen sticky balk.

## 2. Kaarten en blokken
- Alles is een **inklapbaar blok** (oud paneel: `_sec`; dev-paneel: een paneel via een `block-btn`-knop) met een titel en een samenvatting van één regel, zodat je ingeklapt toch het belangrijkste ziet.
- Kerngetallen staan in **kaarten**: titel (klein, grijs), groot getal, één regel uitleg eronder. Hooguit vier naast elkaar; op een telefoon twee.
- Gebruik de laagkleuren van het regelpad: meten blauw, beslissen groenblauw, mengen oranje, uitvoeren groen, effect rood (`layer-*`; zie `vcc-colors.js`). Paars is alleen stroom en komt in het Regelpad niet voor.

## 3. Uitleg in gewone taal
- Elk tabblad begint met **In gewone taal** (oud paneel; in het dev-paneel niet teruggevonden): wat er nu gebeurt en **waarom**, in hele zinnen.
- Leg uit waarom een regel bestaat, niet alleen wat hij doet (bijvoorbeeld: waarom 3 metingen, waarom een rustige periode een half uur is).
- Niet te kort: liever drie duidelijke zinnen dan één vage. Formules, ruwe getallen en logs staan **ingeklapt** eronder, nooit weggelaten.
- Getallen in uitleg moeten kloppen met de code (`core/`). Controleer ze; verzin geen drempels.

## 4. Grafieken
- Tijdgrafieken hebben altijd: bereikknoppen **Laatste uur, 4, 6, 12 en 24 uur** plus **Eigen periode** (dev-paneel, `panel/rooms.js`: Laatste uur, 2, 6 en 12 uur; de 4 en 24 uur van deze regel zijn in het dev-paneel niet teruggevonden), de zoombalk (+ − ◀ ▶, Hele periode), de schuifbalk eronder, slepen om in te zoomen, hover en vastzetten van de tooltip, en legenda-knoppen die een lijn verbergen.
- Andere grafieken (zoals *Warmte nodig per buitentemperatuur*) hebben een vaste legenda, assen met eenheden en een zin eronder die zegt hoe je hem leest.
- Grafieken zijn SVG op pixelbreedte (`_chartWidth()`) en schalen mee met de breedte.

![Warmte nodig per buitentemperatuur](images/panel-leren-warmte.png)

## 5. Plaatjes

*Let op (controle 24-12): deze sectie beschrijft het oude paneel. In het dev-paneel is het ruimteplaatje (doorsnede) nog niet gebouwd.*
- Het **ruimteplaatje** is een doorsnede van één ruimte: kachels met hun meting en stand (golfjes: 1 Low, 2 Medium, 3 High), hoeveel elke kachel te warm meet, de geschatte kamer, het doel, buiten en het warmteverlies (pijlen door de muur, dikker bij meer verlies, met het geleerde verlies). Geen heel huis.
- Elk onderdeel van een plaatje toont details bij aanwijzen, tikken of focus (toetsenbord). Tikken zet ze vast, tikken ernaast sluit. De details blijven open als de pagina ververst.
- Bewegingen stoppen bij `prefers-reduced-motion`. Elk plaatje heeft een `aria-label`.
- Instellingen krijgen een plaatje als dat de keuze duidelijker maakt: de **schaal** voor de drempels en de **vermogensbalken** per stand. Ze werken bij tijdens het typen.

![Drempels als schaal rond het doel](images/panel-instellingen-schaal.png)

## 6. Kleuren
- Gebruik de CSS-variabelen bovenin `STYLE` (oud paneel): `--vcc-room` (kamer), `--vcc-eurom`, `--vcc-target` (doel), `--vcc-forecast`, `--vcc-without`, `--vcc-requested`, `--vcc-delivered` (geleerd/gedaan), `--vcc-low/medium/high` (standen), en `--vcc-wall/inside/ground` voor plaatjes. In het dev-paneel komen de kleuren uit `vcc-colors.js` (zie §12.3); `--vcc-wall/inside/ground` bestaat daar niet.
- Altijd ook leesbaar in het donkere thema: kleur via HA-variabelen of `color-mix` met `--card-background-color`, geen vaste witte vlakken.

## 7. Woorden
- **Te warm gemeten** (EN *reads too warm*): hoeveel de meter in de kachel hoger aangeeft dan de kamer omdat hij de kachel voelt. Niet "voorsprong".
- **Kamer, geschat**: kachelmeting min te warm gemeten, of de kamersensor(groep).
- **Rustige periode**: een half uur waarin VCC zuiver kan meten. **Ingrijpfactor**: hoeveel het geleerde meebeslist.
- Standen heten Uit, Low, Medium, High, Automatisch. Een nieuw begrip krijgt de eerste keer een korte uitleg.
- Controle 24-12: *Kamer, geschat* en *Rustige periode* zijn in het dev-paneel niet teruggevonden. *Ingrijpfactor* en *Te warm gemeten* wel.

## 8. Per kachel
- Te warm gemeten (lead), vermogen per stand, naijltijd en de harde grens horen bij **één kachel**: er kan later een bij komen.
- Het verliesgetal en de geleerde periodes horen bij de **ruimte** (één `Learner` per ruimte, `room.py`). De ingrijpfactor, werkwijze, Doorleren, House-prioriteit, ruimtemaximum en kamersensoren horen ook bij de ruimte (`room_settings.py`).
- Gedeelde instellingen staan apart met de melding dat opslaan voor alle kachels geldt.

## 9. Taal
- Nederlands is de brontekst. Elke tekst gaat via `t()` of ``T`…` ``; de Engelse tekst staat in `EN` (`frontend/panel/common.js`). Na een wijziging mag het controlescript geen ontbrekende sleutels melden en mag de Engelse pagina geen Nederlandse woorden tonen.

## 10. Niets weghalen
- Bestaande functies blijven: bediening met modusknoppen, handmatige stand, doel, Doorleren, ruimte; Regelpad met Rekenpad en Beslissingen; Verwacht en gedaan; Overgeslagen periodes; leerdata wissen; de lijst met alle instellingen; de grafiekfuncties uit punt 4.
- Wil je iets weghalen of samenvoegen, vraag het eerst.
- **Uitzondering, met uitdrukkelijk akkoord van de eigenaar (2026-12-15), alleen voor het nieuwe
  dev-paneel (`vcc-panel-dev.js`)**: de SHC-koppeling-tab vervalt (geen meerwaarde), en binnen
  Regelpad vervallen de uitklapbare "Rekenpad nu"-laagweergave en de Beslissingen-tijdlijn - de
  Stap B-samenvatting (gevraagd%/stand + laatste keuze) is daar dé Regelpad-weergave. Grafieken en
  geleerde data blijven wel behouden en moeten volledig worden overgezet. Zie
  `docs/design/dashboard-pariteit.md` voor de volledige pariteitsinventaris. Zet dit niet als
  "fout" terug zonder een nieuw akkoord van de eigenaar.
  **Bijgewerkt 23-12 (V32, nieuw akkoord van de eigenaar):** het Regelpad krijgt de twee lagen
  terug: *Ruimte* eenmaal met Meten en Beslissen, en per apparaat Mengen, Uitvoeren en Effect. Elke
  stap is ingeklapt één regel met de kerngetallen en uitklapbaar, in NL en EN. Dat vervangt de
  uitzondering voor de "Rekenpad nu"-lagen; de Beslissingen-tijdlijn blijft wel vervallen.
  Kleuren per laag komen uit `vcc-colors.js`: meten blauw, beslissen groenblauw, mengen oranje,
  uitvoeren groen, effect rood. Paars blijft stroom en komt in het Regelpad niet voor.

## 11. Testen en plaatjes
- Test in de demo met nepdata: NL en EN, telefoon (390 px) en laptop (1100 px), licht en donker, zonder fouten in de console en zonder horizontaal scrollen.
- Screenshots in `docs/images/` gebruiken **alleen demodata**: geen echte namen, ruimtes, entiteiten of metingen van een gebruiker.

## 12. Dev-paneel (`vcc-panel-dev.js`, fase 4e) - aanvullende ontwerpregels

Deze sectie geldt voor het live paneel `vcc-panel-dev.js`. Fase 4e is gecutoverd
(2026-12-17): dat paneel staat nu als enige in de sidebar, en de regels hieronder gelden
daarvoor. Secties 1-9 beschrijven het oude `vcc-panel.js` (onder meer de SHC-koppeling-
tab en de tabbladen Overzicht/Regelpad/...) en zijn op een aantal punten niet meer van
toepassing op het live paneel; die herschrijving is nog niet gedaan. Het herontwerp
(kaders, kleuren, knoppen) wijkt bewust af van wat daar staat - zie sectie 10's uitzondering.

### 12.1 Kaderstructuur (kader-in-kader)
- Elke pagina heeft één **totaalkader** (`.detail-frame`, eigen achtergrondkleur zodat
  geneste kaarten van dezelfde kleur niet in elkaar overlopen): de ruimtepagina (hoofd-
  plus detailkaart, apparaten, panelenrij+panelen) en de Huis-pagina (de knoppenrij
  Netwerk, Grafieken, CV, Tapwater, Vermogen en Instellingen) delen hetzelfde totaalkader.
- Binnen het totaalkader krijgt elk afzonderlijk onderdeel zijn eigen kader (`.card`):
  Buitentemperatuur / House-prioriteit / Algemeen op Huis-Instellingen, elk apparaat-
  blok, elk open paneel (Bediening/Regelpad/...), de Huis-netwerk-kaart.
- **Knoppenrijen**: een rij die tussen *weergaven of standen* kiest (Netwerk/
  Instellingen op de Huis-pagina, Thermostaat Uit/Automatisch, Doorleren Aan/Uit, en de panelen-
  schakelrij Bediening/Regelpad/Grafieken/...) krijgt zelf ook een kader
  (`.card.blocks-frame` resp. een `.seg`-rij binnen een gekaderd blok) - zo'n rij ís
  zelf al een bedienelement, geen louter decoratieve koptekst. Een rij met losse,
  onafhankelijke acties (export/backup/reset-chips) blijft ongekaderd: dat zijn geen
  standen om tussen te kiezen, maar knoppen die ieder hun eigen ding doen.
- Het linkermenu (ruimtelijst) heeft zijn eigen kaart per ruimte, met dezelfde
  kopstijl-lijn-logica als de rest.

### 12.2 Koptitelstijl
- Elke `<h3>`/kopregel (`.card h3`, `.detail-heading`, `.sensor-device h5`,
  `.room-hoofd-sub`) krijgt een dunne scheidingslijn eronder (`border-bottom`) en staat
  in `var(--primary-text-color)` (wit in het donkere thema) - nooit in de accentkleur
  van het onderdeel. Een accentkleur (CV-rood, Eurom-amber, doel-blauw) is voor het
  icoon of de lijn in een grafiek/plaatje, nooit voor koptitel-tekst zelf.

### 12.3 Kleurregel (device-identiteit)
- **CV/kraan (cv_zone, setpoint)**: rood/oranje (`--error-color` voor de vlam/ring,
  `--vcc-room`/oranjeachtig voor de kamer-lijn in grafieken).
- **Elektrische kachel (stage, bijv. Eurom)**: paars (`--vcc-power`, de kleur van stroom; in het
  dev-paneel is `--vcc-eurom` daaraan gelijk) - radiator-icoon, ring, Euroms-netwerk-schema-icoon,
  grafieklijn "Kachelmeting", allemaal dezelfde paarse kleur, nooit rood. Besluit van de eigenaar
  (2026-12-24): paars, zoals het paneel nu is.
- **Doel/streeftemperatuur**: blauw (`--vcc-target`).
- Welk apparaat een ruimte verwarmt wordt bepaald door een backend-veld dat
  daadwerkelijk "verwarmt nu" betekent (`heating_on` voor kraan/cv_zone,
  `output_percent > 0` voor stage) - nooit door `demand_percent` (dat is de algemene
  warmtevraag van de ruimte, onafhankelijk van welk apparaattype die invult, en zegt
  dus niets over wélke kleur de vlam moet krijgen). Staat een CV-apparaat én een
  elektrisch apparaat tegelijk aan, dan wint rood (CV-prioriteit).
- Het demand-intensiteit-kleurenschaal (Low/Medium/High, `STAGE_FILL`/
  `STAGE_LEGEND`) is een gedeelde schaal voor warmtevraag-niveau, geen
  apparaat-identiteit, en blijft dus buiten deze regel.

### 12.4 Knopstijl en kleurlogica
- Elke knop (`.chip`, `.btn-pill`, `.block-btn`): tekst **altijd wit**
  (`var(--primary-text-color)`), achtergrond **altijd** het vlakke kaartbeige
  (`var(--card-background-color)`) in rust, rand in de randkleur die hieronder volgt.
  Geen volle kleurvulling in rust.
- **Actief/geselecteerd segment** (aria-pressed="true"/`.active`): rand én een
  transparante kleurtint (~20%, `color-mix`) als achtergrond - niet opnieuw vlak donker.
  Kleur naar functie:
  - **uitzetten/stoppen/pauzeren/uitschakelen** → amber (`.chip-amber`,
    `--vcc-attention`, `#e0a800`) - bijv. Thermostaat "Uit", Doorleren "Uit, bevriezen", Handmatige
    stand "Uit".
  - **aanzetten/inschakelen** → groen (`.chip-good`, `--vcc-delivered`) - bijv.
    Doorleren "Aan".
  - **gewone bediening/navigatie-keuze** → blauw (standaard, `--primary-color`) - bijv.
    Automatisch, een paneeltab, Netwerk/Instellingen op de Huis-pagina.
  - **neutraal** (geen van bovenstaande) → donker met neutrale rand, witte tekst, geen
    kleurtint.
  - **destructief** (reset/wissen) → rood (`.chip-action.danger`, `--error-color`),
    altijd met tint zichtbaar, niet pas bij hover - dit zijn losse acties, geen
    toggle-status.
  - Losse, altijd-gekleurde actieknoppen (export/backup) krijgen `.chip-action` met
    amber/rood/groen naar wat ze doen, niet afhankelijk van een aria-pressed-status.

### 12.5 Iconen per apparaattype
- CV/kraan: een vlam (`--error-color`).
- Elektrische kachel: een radiator met hittegolven (paars) - nooit een bliksem-icoon;
  het bliksem-icoon is gereserveerd voor de echte "ELEKTRA-AANSLUITING"-meter/anchor.
- Kraankaart toont, net als de Eurom-kaart, een vraag%-balk (rood, `.boost-scale`) naast
  de bestaande boost-marge-info.

### 12.6 Label/waarde-rasters en 2-koloms indeling
- Elke label/waarde-lijst (`.detail-row`: Temperaturen, Verwarming, Leren, Sensoren,
  Regelpad, apparaatinfo) gebruikt een **vast tweekoloms-grid**
  (`grid-template-columns: minmax(90px,1fr) auto`), nooit flex met
  `justify-content: space-between` - dat laat de waarde op een andere x-positie
  beginnen per labellengte. Elke waarde begint binnen zijn blok op dezelfde x-positie.
- Een instellingenlijst met genoeg items (House-prioriteit, Algemeen-velden) gebruikt 2
  kolommen (`.prio-grid`/`.wfields`, `auto-fit`/`repeat(2, ...)`), met een compact veld
  vlak naast het label - nooit een volle-breedte rij met het veld aan de verre
  rechterkant. Op smalle schermen (≤560-720px) terug naar 1 kolom.
- Bediening/Regelpad/Sensoren per apparaat: één volle-breedte blok per apparaat
  (`.device-stack`), zelf intern gesplitst in 2 kolommen (`.detail-cols`) - niet
  meerdere apparaten side-by-side in aparte smalle kolommen.

### 12.7 Inputs passen in hun kolom
- Een `<select>`/`<input>` krijgt altijd `max-width: 100%` en, binnen een veldkader
  (`.wfield`), `width: 100%` - nooit de breedte van zijn langste optietekst/inhoud, dat
  steekt buiten het kader.

### 12.8 Eén bewerkplek per instelling
- Elke instelling heeft precies één plek om te wijzigen. House-priority alleen op de
  Huis-tab, Room-priority alleen bij Instellingen per apparaat; een "Algemeen (geldt
  voor alle kachels)"-blok laat room/house-priority er daarom expliciet buiten (anders
  overschrijft een "naar elke kachel"-knop per ongeluk een per-ruimte/per-huis waarde).

### 12.9 Geen verzonnen data
- Toon alleen cijfers die de backend echt levert (`panel/rooms`, `panel/settings`, ...).
  Ontbreekt een getal (zoals "verwarmingstijd vandaag" of "vraagt warmte sinds"), meld
  dat dan expliciet als open/toekomstig punt in plaats van er iets bij te verzinnen of
  een plek te vullen met dubbel getoonde data uit een ander blok.

### 12.10 Compacte kaarten, geen lege ruimte
- Een kaart past zich aan zijn inhoud aan (geen vaste `height`/`flex-basis` die als
  hoogte wordt gelezen in een verticale flex-stack - controleer dat een oude
  `flex-basis`-regel niet per ongeluk hoogte forceert nadat een kaart van een
  horizontale naar een verticale ouder verhuist, zoals de hoofdkaart-bug van de
  twaalfde ronde).

### 12.12 Waarschuwings- en alarmstijl (besluit eigenaar, 2026-12-24)
- Een melding die iets niet ingesteld of niet in orde laat zien, heeft één vaste stijl: een oranje kader
  (rand in `--warning-color`), een korte kop, per punt één regel die zegt wat er gebeurt, en een regel met
  waar het in te stellen is. Dezelfde stijl overal waar het past (Vermogen-pagina, ruimte-instelling,
  Aandacht, alarmen in het Regelpad). Bestaande meldingen die hier nog niet aan voldoen, komen bij de review.
- De linkerrand van een kaart is de markering voor "let op" in het hele paneel. Normaal de kleur van het
  onderwerp (paars voor elektrische kachels); oranje (`--warning-color`) zodra een grens ingrijpt of een
  maximum of vermogen op Hoog ontbreekt. Oranje betekent overal hetzelfde; "Niet opgeslagen" in de
  instellingen is een eigen melding.
- **Rood is een echte fout** (een apparaat dat niet bereikbaar is), en oranje is een beperking of een
  ontbrekende instelling; een beperking is dus geen fout. Dezelfde twee kleuren gelden voor de
  navigatielinks in het linkermenu (de ruimte-kaartjes krijgen een rand links: oranje of rood),
  voor de apparaatkaarten, voor Aandacht op het Huis-overzicht en voor de alarmen in het Regelpad.
  Gedaan: het linkermenu (de ruimte-kaartjes), de Regelpad-kaarten per apparaat en de beperkingsmeldingen
  (oranje tekst met dezelfde rand links). Nog open, in de review (buffer F): de apparaatkaarten in de
  ruimte-pagina en de kranen, Aandacht op het Huis-overzicht, en de alarmen in het Regelpad.

### 12.11 Controle en taal
- Controleer elke wijziging op 1530×940, 1280×800 en 375px (mobiel), licht/donker waar
  van toepassing.
- Nederlands is de brontekst, elke tekst via `t()`/`` T`…` ``, met een bijpassende
  `EN`-sleutel.
- Niets weghalen zonder akkoord van de eigenaar (zie sectie 10) - dit geldt onverkort
  ook voor het dev-paneel.
