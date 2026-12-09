# Roadmap

Een korte lijst van waar dit project naartoe werkt. Afgeronde releases staan
in [`CHANGELOG.md`](../CHANGELOG.md).

## Onderweg / in ontwerp

- **Naamswijziging** naar "Virtual Climate Controller": de integratie en de
  entiteiten krijgen een naam die niet aan Eurom gebonden is. De interne
  domeinnaam (`eurom_virtual_climate`) blijft voorlopig staan zodat bestaande
  installaties hun config entry en entity-ID's behouden.
- **Setpoint-thermostaten (CV)**: een CV-thermostaat (alleen Verwarmen/Uit +
  setpoint, geen standen) laten meeregelen naast kachels met fan mode. Zie
  [`docs/design/setpoint-thermostats.md`](design/setpoint-thermostats.md) voor
  het ontwerp en de open vragen; er is nog geen akkoord om te bouwen.
- **Generieke fan-mode-aansturing**: de band-/leren-/blokken-regeling die nu
  specifiek voor de Eurom is, zo veel mogelijk apparaat-onafhankelijk maken,
  met als eerste aanname dat elke kachel met fan mode dezelfde vier standen in
  dezelfde verhouding heeft. Zie hetzelfde ontwerpdocument.
- **Dashboard compacter maken**: huidig voorstel wordt in een apart thread
  uitgewerkt (zie project-chat); niet hier gedetailleerd.
- **Export verplaatsen**: de huidige export-functie verhuist naar
  Instellingen, als eigen sectie "Export"; wordt in een apart thread gebouwd.

## Richting, nog zonder concrete planning

- Samenwerking tussen een kachel en een CV-thermostaat in dezelfde ruimte
  (prioriteit of afstemming), afhankelijk van de antwoorden in het
  CV-ontwerpdocument.
- Eventuele anticipatie/voorverwarming op het CV-setpoint (apart leermodel,
  niet het bestaande percentage-gebaseerde).
