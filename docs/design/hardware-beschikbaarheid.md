# Hardware-beschikbaarheid: OpenTherm/SAT/P1 (echte installatie van de eigenaar)

**Leesvolgorde: lees dit bestand bij de start van elke sessie die aan OpenTherm/SAT/huis-energie
werkt, voor je ernaar vraagt - voorkomt dat de eigenaar dit opnieuw moet uitleggen.**

Geen echte entity-id's, serienummers, SSID's of andere herleidbare gegevens hieronder of in een
toekomstige aanvulling - alleen het type/soort veld, conform de "No personal data"-regel in
[`CLAUDE.md`](../../CLAUDE.md). Zie ook [`cv-ketelsturing-opentherm.md`](cv-ketelsturing-opentherm.md)
voor het ontwerp zelf.

## Wat al echt live draait (niet mock, niet de test-HA)

De eigenaar heeft op zijn eigen, echte Home Assistant al een werkende OpenTherm Gateway-integratie
op zijn echte CV-ketel, met Alexwijn/SAT (HACS) er al overheen, met 1 ruimte aangesloten. VCC zelf
is hier nog niet op aangesloten/stuurt dit nog niet aan - dit is alleen de bestaande installatie,
niet een VCC-feature.

## OpenTherm Gateway (los apparaat, niet SAT zelf)

Bevestigd beschikbaar als entity:
- Aanvoer/retour-temperatuur van de CV-hoofdleiding.
- Ketel-waterdruk (CV-kring).
- Warmwaterdebiet in de DHW-kring (L/min) - dit is de bron voor `House.hot_water_flow_sensor`.
- TSet/TrSet/TsetCH2 "Override"-sensoren: dit zijn ingestelde setpoints, geen gemeten
  temperaturen - niet verwarren met een echte temperatuurmeting.

**Geeft geen actuele tapwater-temperatuur door** - de ketel rapporteert dat data-ID niet over
OpenTherm. Dat veld blijft dus altijd leeg/onbekend (een dashboard die `null` als "0 graden" toont,
toont daarmee geen storing, zie hieronder). Dit is een beperking van de ketel/het protocol, niet
van SAT of VCC.

## SAT (Alexwijn/SAT)

- Draait al echt op de CV-ketel (niet mock), met 1 ruimte gekoppeld.
- `room_balance` (SAT's eigen diagnostiek) staat op `insufficient_data` - verwacht met nog weinig
  historie en maar 1 ruimte, geen storing.
- SAT's eigen `water_heater`-entiteit (tapwater) heeft geen gemeten temperatuur, alleen een
  setpoint en aan/uit - bevestigd in SAT's eigen broncode, dus hetzelfde punt als hierboven, niet
  een los probleem.
- `sat_multi_area` staat (nog) uit. `sat_dhw_enabled` stond eerder uit, staat nu aan.

## P1-meter (slimme meter)

Bevestigd beschikbaar:
- Actueel vermogen (W), totaal en per fase - dit is de bron voor `House.p1_power_sensor`.
- Cumulatieve energie import/export (kWh, ook per tarief).

Geen gassensor in deze integratie zelf - die zit op een apart apparaat ("Gas Meter"), niet
onder de P1-meter-integratie. **Bevestigd aanwezig (2026-12-21)**: een los gasmeter-apparaat met
een m3-debiet/verbruik-sensor - dit is de bron voor `House.gas_sensor`. Beide bronnen (P1-vermogen
en gasmeter) zijn dus nu bevestigd en werkend; de eigenaar koppelt ze zelf aan de nieuwe velden
zodra daar een UI/WS-commando voor is (nog niet gebouwd).

## Nog ontbrekend/open (voor de Huis-energie stap 3, terugschakelvolgorde)

- Een vermogensmeting per Eurom/kachel (vandaag kent de code alleen een percentage-verhouding
  `power_low`/`power_medium` t.o.v. Hoog, geen Watt-waarde - zie
  `cv-ketelsturing-opentherm.md`'s "Nog openstaand").
- Max vermogen van de hoofdaansluiting (huis).
- Max vermogen per ruimte-groep/zekering.
- Max vermogen per Eurom op stand Hoog, in Watt (kunnen per kachel verschillen).
