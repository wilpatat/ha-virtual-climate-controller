# VCC-paneel na de cutover: huis-energie, ketel, SAT, tapwater (17-22 december)

Vervolg op #111. Die PR was deze branch tot en met 17 december als één commit (de inhoud is
identiek aan commit `4f1c1da`); deze PR bevat alleen wat daarna kwam. De commits van na
17 december zijn op `develop` gerebased (nieuwe branch `claude/vcc-ui-after-cutover`), zodat de
diff alleen het nieuwe werk toont. Alles is gebouwd en getest in de lokale test-Home Assistant, niet in de HA van de
eigenaar.

## Wat dit toevoegt

**Cutover (fase 7, 17 december)**
- Het herontworpen paneel is het enige VCC-paneel. `vcc-panel.js` blijft alleen als referentie
  in de repo.

**Huis-pagina**
- Huis werkt nu als een ruimte: eerst een basisoverzicht (Stroom: P1 nu tegenover het
  huismaximum; Aandacht: ruimtes zonder temperatuur, onbereikbare apparaten), daaronder een
  knoppenrij met panelen: **Netwerk** (het CV- en Euroms-schema), **Ketel**, **SAT**,
  **Tapwater**, **Instellingen**.
- Het paneel onthoudt per browser de laatste ruimte (of Huis) en welke panelen open stonden.
  Zonder eerdere keuze opent Huis, met niets open.
- Het CV-schema: haakse ellebogen met overal dezelfde aanvoer/retour-afstand, de gaskaart links
  en de tapwaterkraan rechts van de ketel. De leiding kleurt op de echt gemeten aanvoer en retour,
  en is grijs zolang er niets gekoppeld is.

**Huis-energie (meten, geen sturing)**
- P1-vermogen, gas (een debietsensor of een cumulatieve meterstand, omgerekend naar m³/h),
  tapwaterdebiet, aanvoer en retour, plus de opsplitsing van gas over CV en tapwater
  (`core/gas_rate.py`, `core/gas_split.py`).
- Stroombegrenzing voor Euroms: per Eurom het vermogen op Hoog, een maximum per ruimte (groep of
  zekering) en een maximum voor het hele huis. Komt het totaal daarboven, dan schakelen Euroms
  terug in de volgorde van House-prioriteit (`core/power_allocation.py`, `_power_capped_stage`).
  Alles staat standaard uit (0 = geen grens).

**Ketel en SAT (alleen lezen)**
- Paneel **Ketel**: status (storing, maakt tapwater, verwarmt CV, rust), vlam, modulatie,
  aanvoer, retour, ΔT, waterdruk, branduren, storing. Komt uit de OpenTherm Gateway-entiteiten
  die bij Instellingen gekoppeld worden (`house.boiler`).
- Paneel **SAT**: de huisbrede regeling (gevraagd en werkelijk ketel-setpoint, stooklijn,
  buitentemperatuur volgens SAT, modulatie, ruimtes die vragen, PWM, vorstbeveiliging, waardoor
  geblokkeerd). Elke ruimte heeft een knop SAT met hoe SAT die ruimte ziet. VCC stuurt SAT niet:
  dat komt na v1.0.

**Tapwater vandaag**
- Nieuwe dagteller (`core/hot_water.py`): exact uit een gekoppelde watermeter, anders door VCC
  opgeteld uit het debiet. Een dag met een gat (HA uit) wordt als onvolledig gemarkeerd in plaats
  van exact te lijken. Wordt bewaard over herstarts en springt om middernacht op nul.
- Ook als HA-sensor "Tapwater vandaag" onder een nieuw apparaat "VCC Huis".

**Sensorkeuzes**
- Elke sensorkeuze in het paneel gebruikt één gedeelde set regels (`frontend/vcc-sensors.js`):
  - Of een sensor past, hangt af van het domein en de device_class, hetzelfde filter als de
    configuratieschermen.
  - Bovenaan komt eerst de vaste sleutel die de integratie zelf aan de sensor geeft (bijvoorbeeld
    de OpenTherm Gateway-sleutel voor retourtemperatuur), dan een algemeen naamdeel.
  - Er staat nergens een vaste entity-id in de code, en VCC's eigen entiteiten worden nooit
    aangeboden.
  - Onderaan staat altijd "toon alle sensoren".
- Nieuw: een watermeter, de ketelvelden en de SAT-regeling koppelen.

**Opgeschoond**
- Een CV-kraan of CV-thermostaat toont bij Instellingen alleen nog wat zijn regeling leest
  (ingrijpfactor, ruimteprioriteit), niet meer de standen, vermogens en overmeting van een
  elektrische kachel. Handmatige stand: geen Laag/Midden/Hoog voor apparaten zonder standen.

## Gedragswijziging in de regeling

**House-prioriteit verdeelt de CV-ketel niet meer over ruimtes.**

Beslissing 10 in `docs/design/cv-ketelsturing-opentherm.md` (bevestigd op 21 december) zegt:
SAT verdeelt de ketel, en House-prioriteit is alleen nog de volgorde waarin Euroms terugschakelen
als de huisaansluiting vol raakt. De oude verdeling stond nog actief in `House.allocate()`. Die
verdeling raakte ook de stand van een Eurom: de voorsprong van een CV-kraan in de ene ruimte kon
een Eurom in een andere ruimte terugschakelen. Gevonden bij de review vóór deze PR.

`House.allocate()` geeft de vraag nu ongewijzigd door. De verdeling binnen één ruimte (fase 4c,
Room-prioriteit) blijft hetzelfde, net als de terugschakelvolgorde. De uitleg in het paneel en
bij de HA-instelling is aangepast.

## Testplan

- Volledige Python-testsuite: `pytest`, 302 tests, allemaal groen.
- `node tests/js/test_vcc_sensors.mjs` (12) en `node tests/js/test_vcc_pipes.mjs` (6). CI draait
  de JS-tests niet; ze zijn lokaal gedraaid.
- `node --check` op elk gewijzigd JS-bestand.
- Live getest in de lokale test-HA op desktop (1530×940, 1280×800) en mobiel (375), met een
  nep-OpenTherm Gateway onder een verzonnen apparaatnaam ("Demo ketel", in
  `scripts/local_ha/config_template`), SAT, de mock-Eurom en mock-kranen.

## Nog niet in deze PR / na te kijken

- Grafieken op de Huis-pagina en het herziene klikgedrag van alle kaarten (stap 4-5 van de
  route naar v1.0).
- Test in de eigen HA met de echte OpenTherm Gateway en SAT. Daar wordt ook de herkenning via
  de vaste sleutel van de integratie pas echt getest; de nep-gateway in de test-HA heeft die niet.
- De HA-number-entiteiten voor kachel-instellingen (bijvoorbeeld vermogen Low/Medium) bestaan
  nog steeds voor een CV-kraan. Het paneel verbergt ze, maar ze weghalen zou bestaande entiteiten
  verwijderen.
- Vóór fase 6: als SAT de kranen direct gaat aansturen, mag VCC's CV-zone-backend ze niet ook
  nog aansturen. Dat moet dan eerst ontworpen worden.
- Geen versiewijziging, geen release, geen tag.

