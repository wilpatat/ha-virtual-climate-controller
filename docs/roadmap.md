# Roadmap

Een korte lijst van waar dit project naartoe werkt. Afgeronde releases staan
in [`CHANGELOG.md`](../CHANGELOG.md).

## Onderweg / in ontwerp

- **Naamswijziging** naar "Virtual Climate Controller": de integratie en de
  entiteiten krijgen een naam die niet aan Eurom gebonden is. De interne
  domeinnaam (`eurom_virtual_climate`) blijft voorlopig staan zodat bestaande
  installaties hun config entry en entity-ID's behouden.
- **Setpoint-thermostaten (CV)**: een CV-thermostaat (alleen Verwarmen/Uit +
  setpoint, geen standen; eerste geval: een Tado-thermostaat via Matter) laten
  meeregelen naast kachels met fan mode. Ontwerp is akkoord bevonden, zie
  [`docs/design/setpoint-thermostats.md`](design/setpoint-thermostats.md).
  Start van de bouw is **na** de naamswijziging hieronder.
- **Generieke fan-mode-aansturing**: de band-/leren-/blokken-regeling die nu
  specifiek voor de Eurom is, zo veel mogelijk apparaat-onafhankelijk maken,
  met als vaste aanname dat elke kachel met fan mode dezelfde vier standen in
  dezelfde verhouding (0/40/60/100 %) heeft. Zie hetzelfde ontwerpdocument.
- **Dashboard compacter maken**: huidig voorstel wordt in een apart thread
  uitgewerkt (zie project-chat); niet hier gedetailleerd.
- **Export verplaatsen**: de huidige export-functie verhuist naar
  Instellingen, als eigen sectie "Export"; wordt in een apart thread gebouwd.

## Richting, nog zonder concrete planning

- Samenwerking tussen meerdere geregelde warmtebronnen (kachel, CV,
  thermostaatkranen) in dezelfde ruimte: pas relevant zodra
  thermostaatkranen (TRV's) erbij komen.
- Anticipatie/voorverwarming op het CV-setpoint als eigen leermodel (de eerste
  versie mag het setpoint ook 1:1 doorzetten).
