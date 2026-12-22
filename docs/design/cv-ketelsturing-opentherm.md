# CV-ketelsturing via OpenTherm: future request

Status: **vooronderzoek en ontwerp afgerond, nog niet gebouwd (future request)**.
Dit document legt vast wat is onderzocht en besloten voor een mogelijke latere fase, na de
setpoint-thermostaten (zie [`docs/design/setpoint-thermostats.md`](setpoint-thermostats.md)):
meerdere CV-zones met radiatorkranen, aangestuurd via een OpenTherm-ketelkoppeling, in plaats van
alleen de ene CV-thermostaat in de woonkamer. Het is een richting, geen actieve build-taak: er
verandert in deze fase geen code.

## Aanleiding

Het setpoint-ontwerp (vorige fase) regelt één CV-thermostaat in de woonkamer. Een mogelijke
volgende stap is een CV met meerdere zones: elke ruimte krijgt een of meer radiatorkranen, en de
door VCC berekende warmtevraag per ruimte zou uiteindelijk de ketel moeten aansturen via
OpenTherm. De bestaande CV-thermostaat (hierna **CV-thermostaat**, niet merk-specifiek benoemd)
blijft fysiek aangesloten en dient minimaal als fallback.

## Hoe Smart Heating Control (SHC) hiermee omgaat

SHC (domein `advanced_climate`) is de scheduler die VCC vandaag al alleen-lezen volgt via
`panel_shc.py`. Relevant:

- SHC stuurt zones altijd via de standaard climate-services (`set_temperature`,
  `set_hvac_mode`), nooit via een eigen protocol. Met een generic thermostat kiest SHC alleen het
  preset; de onderliggende thermostaat blijft zelf werken.
- SHC noemt zelf een ketel met een "weer-curve" en start de ketel alleen als een kamer vraagt,
  maar beschrijft niet hoe meerdere zone-vragen worden samengevoegd tot één ketel-/
  OpenTherm-setpoint. Er is geen aanwijzing dat SHC zelf OpenTherm spreekt.
- Conclusie: SHC regelt per zone-thermostaat en verwacht dat er onder elke zone al een werkend
  climate-apparaat staat. "Meerdere zone-vragen → één ketelmodulatie" moet apart worden ingevuld
  (door VCC en/of SAT), net als bij de community-projecten hieronder.

## Bestaande integraties en hardware (onderzocht)

| Project | Wat het doet | Meerdere zones naar 1 ketel | Fallback naar fysieke thermostaat | Onderhoud |
| --- | --- | --- | --- | --- |
| [SAT (Alexwijn/SAT)](https://github.com/Alexwijn/SAT) | PID + buitentemp.-compensatie en stooklijn; stuurt boiler-setpoint en DHW via OpenTherm; auto-tuning; overshoot-protectie, PWM | Ja: extra kamers als TRV-climate-entiteiten; grootste kamerfout stuurt de PID (Comfort) of alleen de hoofdthermostaat (Eco) | Ja, expliciet: fysieke thermostaat als primair; SAT houdt setpoint gesynchroniseerd en dient als backup bij HA-uitval | Actief, HACS |
| [OpenTherm Gateway (opentherm_gw, in HA-core)](https://www.home-assistant.io/integrations/opentherm_gw/) | Core-integratie voor een OTGW-apparaat: 1 climate-entiteit, control-setpoint-override, DHW-acties, sensors | Nee, is de laag-niveau gateway-koppeling zonder zone-logica; levert wel `set_control_setpoint` als bouwsteen | Terug naar 0°C geeft controle terug aan de thermostaat | Door HA-core zelf |
| [Versatile Thermostat](https://github.com/jmcollin78/versatile_thermostat) | Volledige thermostaat-integratie voor kachels/TRV's | Geen OpenTherm-steun (issue #660 gesloten, buiten scope van het project) | n.v.t. | Actief, maar niet voor dit doel |
| [ESPHome opentherm-component](https://esphome.io/components/opentherm.html) | Firmware-component voor een ESP32/ESP8266 als OpenTherm-master/-gateway | Nee, zelf alleen de hardware/firmware-laag; SAT heeft er een kant-en-klare configsectie voor | Geen eigen fallback-logica | Community-onderhouden |

Community-consensus (HA-forum "Opentherm Multi Room brainstorming"): stuur één setpoint en één
gemeten temperatuur naar de OpenTherm-laag, gekozen op basis van de kamer met de grootste
afwijking; per-kamer regeling blijft on/off op het TRV/radiatorniveau, de modulatie zelf laat je
aan de OpenTherm-laag (PID in SAT).

## Hoe VCC hierop aansluit, zonder dubbel werk

VCC bouwt geen eigen PID-regelaar of OpenTherm-stack — dat is precies wat SAT al doet, actief
onderhouden en met expliciete fallback-steun.

1. **Warmtevraag per kamer**: VCC berekent dit al (band/leren-logica, `core/learn.py`). Voor een
   CV-zone is dit, net als in het setpoint-ontwerp, een virtuele target + eventueel
   vooruitgestuurd setpoint, geen percentage.
2. **Zone-climate volgt SHC, niet het aantal kranen**: per ruimte komt er één `climate`-entiteit
   (zoals SHC dat al verwacht); **alle radiatorkranen in die ruimte vallen onder die ene
   zone-climate**, tenzij SHC dat zelf anders regelt. VCC stuurt die entiteit via de standaard
   `set_temperature`/`set_hvac_mode`-services.
3. **Het samenvoegen van zone-vragen tot één ketelmodulatie laat je aan SAT over.** SAT is zelf
   al gebouwd om dit te doen (Comfort/Eco heating-mode, grootste-kamerfout-als-PID-input) en
   spreekt zelf met de OTGW-laag.
4. **Fallback = de CV-thermostaat zelf, geen los apparaat**: bij uitval van VCC of SAT valt de
   gateway terug op het setpoint dat de CV-thermostaat zelf aangeeft (monitor mode, zie
   hardware-sectie), net als de situatie vandaag zonder VCC/SAT ertussen.

VCC schrijft dus geen OpenTherm-code en geen PID; het enige nieuwe werk is de CV-zone als tweede
"backend" naast de bestaande kachel-/setpoint-backends, en een eenmalige SAT-configuratie (zones,
Comfort/Eco-modus, CV-thermostaat als primary).

### Twee verschillende "SAT"'s — uit elkaar getrokken

Let op: er zijn twee ongerelateerde projecten met dezelfde naam "SAT". De tabel hierboven
beschrijft **Alexwijn/SAT**, een losse Home Assistant HACS-integratie. De **OTGW-firmware**
(2.0.0, de firmware die op de bestelde Wemos LOLIN S3 Mini komt te draaien) heeft daarnaast een
**eigen, ingebouwde "Smart Thermostat (SAT)"**, die rechtstreeks op de gateway zelf draait, tot 4
zones via MQTT (`sat/zone/<idx>/room_temp`, `sat/zone/<idx>/setpoint`).

**Beslist**: de ingebouwde SAT ondersteunt te weinig zones (max. 4) voor het aantal ruimtes hier.
Daarom wordt dat niet gebruikt: **Alexwijn/SAT (HACS, binnen Home Assistant)** combineert de
zone-climate-entiteiten tot één ketelsetpoint. VCC publiceert dus niet rechtstreeks naar
MQTT-zoneslots.

### Home Assistant-koppeling van de gateway

Via MQTT met auto-discovery, niet via de ingebouwde `opentherm_gw`-core-integratie (die geeft
alleen basale thermostaatbediening over een legacy TCP-poort). Opzet: een MQTT-broker
(Mosquitto-add-on) in HA, broker-gegevens invullen in de OTGW-webinterface onder Settings > MQTT,
discovery-prefix laten overeenkomen met HA; de gateway en zijn entiteiten verschijnen dan vanzelf
onder Instellingen > Apparaten en diensten > MQTT.

## Zone-model: VCC regelt intern, SHC/SAT zien alleen de ruimte

Niet simpelweg de kranen in een ruimte gelijk aansturen op basis van één gemiddelde: VCC regelt
de kranen zo dat hun sensoren naar dezelfde temperatuur toe convergeren — warmte geleidelijk en
gelijkmatig verdelen in plaats van dat de ene radiator eerder warm is dan de andere. SHC/SAT
blijven naar buiten toe maar één `climate`-entiteit per ruimte zien en weten niets van de losse
kranen; de verdeling daaronder is VCC's eigen taak.

**Werkidee voor die verdeling (nog uit te werken)**: bij warmtevraag gaat een kraan standaard
helemaal open; zodra er warmte aankomt, wordt de kraan teruggeregeld. Bij meerdere kranen in één
ruimte is er meestal één kraan die het eerst/het meest warmte ontvangt — die wordt de "master",
en de andere kraan/kranen worden bijgeregeld op basis van die master-temperatuur. Welke kraan
master is kan wisselen (op interval, of bij een afwijking van x graden). Elke losse kraan wordt
gekoppeld aan een specifieke OpenTherm-regelaar/-zone, en die koppeling is aan een kraan óf aan
een andere thermostaat — minimaal blijft de CV-thermostaat in de woonkamer behouden als zo'n
gekoppelde regelaar.

**Beantwoord**: de kranen worden gekoppeld zoals VCC nu ook de bestaande kachels koppelt —
dezelfde generieke interface-afhandeling (state/command/echo), alleen met een setpoint-doel in
plaats van een fan-mode. Welke kraan master is, wordt niet vast gekozen maar op basis van
warmtegedrag — bijvoorbeeld de kraan die bij een nieuwe warmtevraag het eerst reageert/warm
wordt. Hoe de "gewenste temperatuur per kraan" precies naar één setpoint wordt vertaald
(gemiddelde vs. grootste afwijking) blijft openstaand, zie "Nog openstaand".

**Radiatorkranen**: de gebruiker regelt zelf dat de kranen als standaard entiteiten in Home
Assistant beschikbaar komen. Voor de vermoedelijke IKEA LILJEBAGGE (Matter over Thread) geldt:
alleen `climate.*` (doeltemperatuur, gemeten kamertemperatuur, heat/off) en een batterij-sensor,
**geen directe klepstand (0–100%) uitleesbaar of instelbaar** — dat ligt aan het
Matter-thermostaatprofiel. Dit past bij de al genomen beslissing voor setpoint-aansturing in
plaats van klepstand-aansturing: VCC stuurt "vol open"/"terugregelen" aan door de doeltemperatuur
van de kraan te verhogen/verlagen, niet door een klepstand te zetten. Vereist bovendien een Thread
Border Router (bv. HA Connect ZBT-1/ZBT-2, IKEA DIRIGERA, Apple TV 4K, Google Nest Hub 2e gen).

## Regelkringen: technischer uitgewerkt

VCC krijgt een nieuwe regelketen naast de bestaande kachel-keten, met dezelfde bouwstenen
(Desired State Manager, Command Manager, Physical Change Monitor, debounce) maar een eigen set
regelkringen:

1. **Kraan-regelkring (binnen een ruimte)**: elke radiatorkraan krijgt zijn eigen
   command-lifecycle (Pending/Confirmed/Not confirmed/Superseded/Cancelled/Offline) en eigen
   debounce-timer, net als de bestaande kachel vandaag. Een kraan wordt aangestuurd via dezelfde
   generieke interface-afhandeling (state → command → feedback/echo-herkenning) als de
   heater-backend; alleen het fysieke doel verschilt (setpoint in plaats van fan-mode).
2. **Master/slave-kring**: binnen een ruimte met meerdere kranen bepaalt VCC periodiek welke
   kraan master is, op basis van warmtegedrag — bijvoorbeeld de kraan die bij een nieuwe
   warmtevraag het eerst een temperatuurstijging laat zien. De overige kranen krijgen een eigen
   regelkring die de mastertemperatuur als setpoint gebruikt. Exact wisselmechanisme (interval
   vs. afwijkingsdrempel) is nog niet vastgelegd.
3. **Zone-kring (ruimte → climate-entiteit)**: het resultaat van de kraan-kring (gewenste
   ruimtetemperatuur) wordt, net als bij de setpoint-thermostaten, geschreven naar één
   `climate`-entiteit per ruimte via `set_temperature`, met dezelfde desired-state-scheiding en
   echo-herkenning (VCC's eigen schrijfactie mag niet als "manuele ingreep" worden gelezen bij het
   volgende physical-change-event).
4. **SAT-kring (ruimtes → ketel)**: Alexwijn/SAT (HACS, binnen HA) combineert de
   zone-climate-entiteiten tot één ketelsetpoint en spreekt zelf met de OTGW-laag; VCC schrijft
   dus niet rechtstreeks naar OpenTherm of MQTT-zoneslots.
5. **Regeltype**: setpoint-temperatuuraansturing (een gewenste graad), net als bij de
   CV-thermostaat — niet percentage/stage-aansturing zoals bij de bestaande kachel.

## Hardware, vastgelegd

Vastgelegde hardwarekeuze (classic OTGW-gateway, geen zelfbouw):

- **Classic OTGW (OpenTherm Gateway WiFi)** — zit in serie **tussen** de CV-thermostaat en de
  ketel ("monitor mode"): thermostaat → gateway → ketel. De gateway kan meeluisteren, overnemen
  (gateway mode), of transparant doorlaten (monitor/fail-safe mode) als hij zelf uitvalt — precies
  het model waar Home Assistant's eigen `opentherm_gw`-integratie voor gebouwd is, en waarmee de
  CV-thermostaat fysiek aangesloten blijft als fallback.
- **Transparante behuizing**.
- **Wemos LOLIN S3 Mini (ESP32-S3)** als WiFi-interface — niet de ESP8266-variant: de
  OTGW-firmware laat ESP8266-steun vanaf versie 2.0.0 vallen wegens RAM-tekort; de 2.0.0-lijn is
  gebouwd voor ESP32-S3.

Afgewogen en afgevallen: kant-en-klare ESPHome-gateways (bv. HomeMaster OpenTherm Gateway) hebben
maar één OpenTherm-aansluiting en zijn zelf de enige master op de bus — geen aparte aansluiting
voor een bestaande thermostaat ertussen, dus niet geschikt om de CV-thermostaat hardwired te
laten als fallback. CoperniTherm's Shelly-OpenTherm-variant is zelfbouw (zelf te solderen
adapterbordje + herflash) en viel om die reden ook af.

## Risico's

- **SAT is community-onderhouden, geen HA-core.** Breaking changes zijn mogelijk; dit is
  aanvaardbaar risico zolang de fallback naar de CV-thermostaat intact blijft.
- **Eén kamer/kraan kan een andere verwaarlozen.** De grootste-afwijking-aanpak kan een kamer of
  kraan die net iets minder tekort heeft onderbedienen; te verifiëren in de implementatiefase.
- **Hardwarelaag (OTGW) is een los, fysiek punt van falen.** Een niet-reagerende gateway moet een
  vervallen/standaard-setpoint krijgen in plaats van vast te lopen op de laatste waarde.
- **Fallback-pad moet getest, niet alleen aangenomen worden**: dat de gateway bij uitval
  terugvalt op het setpoint van de CV-thermostaat zelf hoort in de hardware-checklist
  (`docs/TESTING.md`), net als de meerdaagse opwarm-scenario's.
- **Twee regelaars in dezelfde ruimte** (kachel + CV-zone): vandaag geen probleem (één config
  entry per apparaat, bestaande verstoringsdetectie in `Learner`). Richting voor een latere fase:
  als een ruimte zowel een kachel als een CV-zone heeft, de kachel op basis van geleerd gedrag de
  vertraging van de CV-warmtevraag laten overbruggen, en later kiezen tussen gas en stroom op
  basis van de actuele (eventueel dynamische) prijs. Geen ontwerpbeslissing nu.
- **Desired-state-scheiding, echo-herkenning, commandoloops, opstart/offline-resync**: dezelfde
  ontwerpprincipes die VCC voor de bestaande kachel al heeft (virtuele target los van wat echt
  verstuurd wordt, eigen commando's herkennen als eigen echo, geen commandoloop tussen VCC en SAT
  op dezelfde entiteit, opstart/offline-resync) gelden opnieuw voor de CV-zone-backend, nu op de
  zone-`climate`-entiteit in plaats van de kachel.

## Beslissingen

1. Gateway-hardware vastgelegd (zie hierboven), geen zelfbouw (geen zelf solderen; een los
   kant-en-klaar bordje plaatsen is wel akkoord).
2. Regelgedrag mag al verder uitgewerkt en gesimuleerd worden zonder de hardware af te wachten;
   de echte OpenTherm/SAT-koppeling en -tests wachten op de gateway.
3. Zone-model volgt SHC: per ruimte één `climate`-entiteit, niet per kraan.
4. Naamgeving: "CV-thermostaat" in plaats van merk-specifieke namen.
5. Eerste versie zet de target 1:1 door (geen anticipatie/leren); een leermodel voor de CV-zones
   komt in een latere stap.
6. Kraan-koppeling volgt dezelfde generieke interface-afhandeling als de bestaande kachel-backend.
7. Ingebouwde SAT (OTGW-firmware) valt af wegens te weinig zone-slots; Alexwijn/SAT (HACS) voegt
   de zones samen tot één ketelsetpoint.
8. Regeltype is setpoint-temperatuuraansturing, niet percentage/klepstand-aansturing.
9. **SAT-zone-model, bevestigd (2026-12-21)**: geen verzonnen hoofdruimte. Elke échte ruimte
   krijgt zijn eigen SAT-Area/climate-entiteit. VCC bepaalt nog steeds zelf per ruimte het doel
   (eigen leren/prioriteit via `room.py`); het samenvoegen van alle ruimte-vragen tot één
   ketelsetpoint laat je aan SAT over (geen harde limiet op aantal ruimtes in SAT's eigen code).
10. **`house_priority` krijgt een nieuwe betekenis (bevestigd 2026-12-21)**: niet langer "welke
    ruimte krijgt de Eurom" - die aanname is vervallen, elke Eurom staat fysiek vast in zijn
    eigen ruimte en verwarmt alleen die ruimte, geen gedeeld/verplaatsbaar apparaat. De nieuwe
    betekenis: de rangorde waarin Euroms terugschakelen zodra de totale huisaansluiting (gemeten
    via de P1-meter) richting zijn maximale stroom/vermogen gaat. `House.allocate()` (house.py)
    blijft dus bestaan, maar regelt straks stroom-afregeling tussen Euroms, niet meer CV-ketel-
    fairness tussen ruimtes (dat wordt SAT's eigen taak, zie punt 9) - dit moet nog gebouwd worden,
    zie "Nog openstaand" hieronder.

## Nog openstaand

- Kraan-naar-setpoint-vertaling binnen één ruimte: gemiddelde of grootste afwijking (zie
  "Zone-model" hierboven).
- Exact master/slave-wisselmechanisme tussen kranen (interval of afwijkingsdrempel, gebaseerd op
  warmtegedrag).
- Exacte SAT-configuratie (Comfort/Eco, welke kamer/kraan de hoofdthermostaat is) wordt bij de
  implementatie uitgezocht.
- **Vermogensmeting per kachel ontbreekt nog** (nodig voor punt 10's stroom-afregeling via de
  P1-meter): vandaag kent de code alleen `power_low`/`power_medium` als percentage van High
  (`const.py`/`number.py`), met Watt-waarden voor de Alutherm 2000 (800/1200/2000 W) alleen als
  voorbeeldtekst in de omschrijving - geen echt configureerbaar of gemeten Watt-veld per
  apparaat. Voor een echte stroom-afregeling (gevraagd vermogen per ruimte óf een losse meter
  per kachel/ruimte, tenzij alleen de P1-totaalmeting beschikbaar is) moet dit nog worden
  uitgewerkt - alleen gedocumenteerd hier, nog niet gebouwd.

## Huis-energie: bouwvolgorde-voorkeur van de eigenaar (2026-12-21)

Nog niet gebouwd, alleen vastgelegd als richting voor de volgende stappen:

1. **Eerst SAT op huisniveau** (niet "buisniveau" - gecorrigeerd door de eigenaar
   2026-12-21: dit is de huisbrede/ketel-kant van het ontwerp, zie `House.allocate()`/punt
   9 hierboven, vóór verdere per-ruimte-detaillering), de Eurom-meting ook als max-vermogen
   via de P1-meter (zie punt 10 en het vermogensmeting-punt hierboven), **en meteen ook de
   gasmeter-opsplitsing erbij** (bevestigd door de eigenaar 2026-12-21: "ja gas erop" - dus
   niet pas in een latere stap, zie punt 2 hieronder, die hiermee samenvalt).
2. **Gasmeter-opsplitsing (onderdeel van stap 1, niet een latere stap)**: met
   aanvoer/retour-temperatuur, tapwater en de gasmeter is een echte warmtebalans te maken.
   De gasmeter van de eigenaar voedt alleen de CV (niet een los fornuis/kooktoestel), dus het
   gasverbruik is cijfermatig op te splitsen in "voor tapwater" en "voor verwarmen" zonder
   een aparte warmtewater-gasmeter nodig te hebben.
3. **Stroomverdeling (Euroms, punt 10 hierboven)**: bekend via het straks per ruimte gevraagde
   vermogen, verdeeld door wat de P1-meter als totaal toelaat - tenzij er alsnog een meter per
   kachel of per ruimte komt (dan is die de eerste bron, de P1-verdeling de fallback, zelfde
   "eigen waarde wint, anders de gedeelde fallback"-vorm als `House`'s buitentemperatuur
   vandaag al heeft).

## Huis-overzicht-tekening: gas/tapwater + stroom (UI-input van de eigenaar, 2026-12-21)

Nog niet gebouwd. Vastgelegd zodat dit niet verloren gaat voordat de uitwerking klaar is:

- **Gas**: de gasmeter staat in het echt links van het huis, dus de CV-"Huis-netwerk"-kaart
  (`vcc-pipes.js`/`_houseOverviewBody`) krijgt daar een gasmeter-aansluiting, met een
  leiding naar de ketelkaart - spiegelbeeld van hoe de CV-aanvoer/retour er nu in staat, niet
  een letterlijke kopie van het meegestuurde voorbeeldplaatje (dat was alleen een idee, geen
  pixel-voor-pixel sjabloon).
- **Ketelkaart**: uitgebreid met een infoblok zoals het meegestuurde OpenTherm Gateway-
  voorbeeld (stand-by/modulatie/aanvoer/retour/druk, tapwater-temperatuur), maar in VCC's
  eigen beeldtaal (dezelfde kaart-/kleurstijl als de bestaande CV- en Eurom-kaarten), niet
  het voorbeeldplaatje zijn eigen vormgeving.
- **Stroom (Euroms)**: zelfde soort aansluiting als gas, maar zonder tapwater-aftakking (een
  Eurom heeft geen warmwaterkant). De huidige gele leidingkleur wordt een andere kleur die
  bij stroom past, niet dezelfde gele kleur als de CV-aanvoerleiding. De eigenaar leverde een
  kleurentabel als richtlijn (nog te kiezen welke exact, zie open vraag hieronder):
  - Stroomverbruik (afname): paars `#8B5CF6` of amber/oranje `#F59E0B`
  - Teruglevering/zon: groen `#10B981`
  - Gasverbruik: rood/roze `#EF4444`
  - Waterverbruik (indien ooit relevant): blauw `#3B82F6`

**Open vraag naar de eigenaar**: amber/oranje of paars voor de stroomleiding? Zodra dat
vaststaat, kan de leiding-logica (`vcc-pipes.js`, pure/geteste functie net als de bestaande
CV-leidingen) en de kaartopmaak gebouwd en eerst in de test-HA getoond worden.

## Niet in scope van dit voorstel

- Er wordt in deze fase nog niets gebouwd: config flow, entiteiten en sidebar blijven ongewijzigd
  tot het ontwerp verder is uitgekristalliseerd en de implementatie expliciet wordt opgepakt.
- Coördinatie tussen kachel en CV in dezelfde ruimte (TRV-fase) is latere richting, zie
  [`docs/ROADMAP.md`](../ROADMAP.md).

## Vervolg

Zie [`docs/ROADMAP.md`](../ROADMAP.md) voor waar dit als toekomstige richting staat. Dit document
beschrijft een future request: er wordt pas op een eigen implementatie-branch gebouwd zodra dit
expliciet wordt opgepakt.

## Ketelsturing via SAT op huisniveau: wat VCC doorgeeft (ontwerp, nog niet gebouwd)

Uitwerking van punt 9 hierboven (geen verzonnen hoofdruimte, elke échte ruimte zijn eigen
SAT-Area/climate-entiteit), aangevuld met de gasmeter-opsplitsing uit de "Huis-energie"-sectie.
Dit is alleen ontwerp: geen code die iets aanstuurt, geen configurable velden, geen UI.

### Wat VCC per ruimte aan SAT doorgeeft

- Per ruimte precies één waarde: de door VCC bepaalde ruimte-target (dezelfde target die de
  bestaande kachel-/klep-backends al krijgen), gezet via `climate.set_temperature` op die
  ruimte's eigen SAT-zone-climate-entiteit - 1:1 doorgezet, geen anticipatie/leren in deze
  eerste stap (zelfde principe als punt 5 hierboven, nu toegepast op de CV-zone-backend in
  plaats van de kachel).
- VCC bepaalt dat doel zelf, met de bestaande ruimte-logica (`room.py`: geleerd gedrag,
  prioriteit, `Room.allocate()`) - SAT ziet alleen het resultaat per ruimte, niet hoe VCC
  daaraan komt. VCC telt geen gas/stroom/tapwater mee in die per-ruimte-target: de
  gasmeter-opsplitsing en de P1-gebaseerde stroomverdeling (zie "Huis-energie" hierboven)
  blijven huis-brede/informatieve lagen, niet een input voor de ruimte-target zelf.
- Het samenvoegen van alle ruimte-targets tot één ketelsetpoint blijft, zoals al vastgelegd in
  punt 9, volledig aan SAT zelf - VCC stuurt geen ketel-setpoint rechtstreeks aan en leest geen
  "hoeveel procent vraagt de ketel" terug om zijn eigen target bij te stellen.

### Bij sensoruitval

- **Ruimte-sensor (de thermostaatsensor waar VCC zijn target op baseert) valt uit**: geen nieuw
  gedrag nodig - dit is al de bestaande sensor-dropout-afhandeling van `Learner`/`Controller`
  voor elke backend, de CV-zone-backend volgt gewoon dezelfde regels als kachel/klep vandaag.
- **De SAT-zone-climate-entiteit zelf wordt `unavailable`**: nog een open punt (zie hieronder) -
  waarschijnlijk dezelfde vorm als de bestaande heater-unavailable-afhandeling (loggen, niet
  crashen, geen setpoint sturen zolang de entiteit weg is, hervatten zodra hij terugkomt), maar
  dit moet nog echt uitgewerkt en getest worden tegen hoe SAT zich in de praktijk gedraagt bij
  een tijdelijk weggevallen zone.
- **De OTGW-gateway zelf valt uit** (geen gateway = geen enkele zone meer aanstuurbaar): dit
  staat al als risico hierboven ("Hardwarelaag (OTGW) is een los, fysiek punt van falen") en
  hoort in de hardware-checklist (`docs/TESTING.md`), niet opnieuw per-ruimte opgelost.

### Nog openstaande vragen voor de eigenaar

- Welk gedrag is gewenst als een SAT-zone tijdelijk `unavailable` is: ruimte op de laatst bekende
  target laten staan, of een veilige terugvalwaarde versturen zodra de zone terugkomt?
- Heeft SAT's eigen regellogica (PID/weersafhankelijke curve, voor zover aanwezig) invloed op hoe
  snel een door VCC gezette target echt effect heeft op de ruimte - en moet VCC daar in een
  latere fase rekening mee houden (vergelijkbaar met de bestaande `lag_minutes`/lead-correctie
  voor de kachel)?
- Blijft de gasmeter-opsplitsing (tapwater vs. verwarmen) een puur informatieve/CV-overzicht-laag,
  of moet die later ook meewegen in een ruimte-target (bijvoorbeeld: minder ruimte geven tijdens
  een actieve tapwatervraag)? Vandaag aangenomen: puur informatief, geen invloed op targets.
- Elke-ruimte-eigen-zone (punt 9) is bevestigd, maar de exacte SAT-configuratie per zone (Comfort
  vs. Eco, welke modus VCC moet zetten) staat nog open - zie "Nog openstaand" hierboven, dit
  wordt pas bij de implementatie met de eigenaar uitgezocht, niet hier al verondersteld.
- **Comfort vs. Eco, voorlopige richting (2026-12-21, nog te verifieren bij de echte koppeling)**:
  volgens SAT's eigen documentatie bepaalt deze instelling, bij een multiroom-opstelling, alleen
  welke ruimte's afwijking meetelt voor SAT's eigen ketelsturing - niet een temperatuur-override
  van wat VCC per ruimte zet. Comfort laat alle ruimtes meetellen (de grootste afwijking wint),
  Eco alleen de hoofdruimte. Voor VCC's opzet (elke ruimte vraagt zijn eigen, voor SAT gelijkwaardige
  zone aan) is Comfort dus vermoedelijk de juiste stand, zodat geen ruimte structureel wordt
  genegeerd - dit is niet in SAT's documentatie expliciet bevestigd voor een externe
  `climate.set_temperature`-aanroep per zone, dus pas bij de echte OpenTherm/SAT-koppeling
  definitief te verifieren, niet als aanname in te bouwen.
