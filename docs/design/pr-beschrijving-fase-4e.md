# VCC (nieuw): herontwerp zijpaneel fase 4e, ronde 1-12

Nieuw, apart sidebar-item ("VCC (nieuw)") naast het bestaande productiepaneel. Het
bestaande paneel (`vcc-panel.js`) blijft ongewijzigd en actief; er is geen cutover, geen
release en geen tag in deze PR. Alles is lokaal gebouwd en getest in de lokale test
Home Assistant, niet in de eigenaar's eigen omgeving.

## Per onderdeel

**Backend (`panel_data.py`, `panel.py`)**
- `panel_data.py`: nieuw `heating_on`-veld per apparaat (bestaande `_heating_on(ctrl)`-
  helper, nu ook naar het paneel doorgegeven) - nodig om "verwarmt dit apparaat echt"
  correct te tonen, los van `demand_percent`/`output_percent` die dat niet altijd
  betekenen.
- `panel.py`: registratie van het nieuwe, aparte dev-paneel ("VCC (nieuw)") met een
  content-hash in de module-URL voor cache-busting.

**Dev-paneel (`frontend/vcc-panel-dev.js`, nieuw bestand)**
Volledig nieuw zijpaneel, stap voor stap opgebouwd: ruimtelijst per verdieping,
ruimte-detail (basisinfo altijd zichtbaar + knoppenrij Bediening/Regelpad/Grafieken/
Optimalisatie/Sensoren/Instellingen), Huis-overzicht met een CV/Euroms-netwerkschema
(aanvoer/retour-hoofdleiding, inklapbare verdiepingen), apparaatkaarten per
backend_kind (stage/setpoint/cv_zone), data-reset (geleerde waarden/kalibratie wissen),
eigen grafiekperiode, en een consistente kader-/koptitel-/knopkleurstijl (zie
`docs/dashboard-richtlijnen.md` sectie 12 voor de vastgelegde regels).

**`frontend/vcc-pipes.js`** (nieuw bestand)
Pure, los geteste functie (`buildRiserSegments`) die de leiding-geometrie van het
Huis-netwerkschema berekent - geen tekenlogica gemengd met geometrie.

**Tests**
- `tests/js/test_vcc_pipes.mjs` (nieuw): unit-tests voor `vcc-pipes.js`'s geometrie.
- `tests/test_cv_overview.py`, `tests/test_panel.py`: uitgebreid voor het nieuwe
  `heating_on`-veld en de dev-panel-registratie.

**Documentatie**
- `docs/dashboard-richtlijnen.md`: nieuwe sectie 12 met alle ontwerpregels specifiek
  voor dit dev-paneel (kaderstructuur, koptitelstijl, kleurregel, knopstijl, iconen,
  label/waarde-rasters, taal/breedte-controle).
- `docs/design/ui-status.md` (nieuw): nulpunt-samenvatting - wat er staat, wat bewust
  anders is dan het oude paneel, wat openstaat, het vervolg van het plan.
- `docs/design/dashboard-audit.md` (nieuw): dubbelingen/inconsistenties-audit plus een
  toetsing van elke ontwerpregel tegen de huidige UI.
- `docs/design/dashboard-pariteit.md`: pariteit-overzicht met het bestaande paneel.
- `CLAUDE.md`: status per fase, bijgehouden na elke ronde.

## Testplan

- `node --check` op elk gewijzigd JS-bestand.
- Volledige Python-testsuite (`pytest`, 245 tests, allemaal groen).
- Live handmatig getest in de lokale test Home Assistant op 1530×940, 1280×800 en
  375px (mobiel), met de mock-apparaten (Eurom, CV-thermostaat, radiatorkranen).
- `tests/js/test_vcc_pipes.mjs` voor de leiding-geometrie.

## Wat deze PR nadrukkelijk niet doet

- Geen cutover: het bestaande productiepaneel (`vcc-panel.js`) blijft ongewijzigd en
  is nog steeds wat de eigenaar in zijn eigen Home Assistant gebruikt.
- Geen release, geen beta, geen git-tag.
- Geen fase 5 (module-opsplitsing van `vcc-panel.js` zelf) - dat punt is losgelaten,
  het oude paneel wordt niet meer verder opgesplitst.
- Geen wijziging aan de eigenaar's eigen Home Assistant-configuratie.
