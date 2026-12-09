# Setpoint-thermostaten (CV) in VCC: ontwerp en open vragen

Status: **voorstel, nog niet gebouwd**. Dit document legt vast wat er is onderzocht
zodat de keuzes en aannames navolgbaar zijn, en vraagt op een aantal punten een
beslissing voordat we beginnen met bouwen.

## Aanleiding

VCC regelt vandaag een Eurom-kachel: een apparaat met discrete standen (Off/Low/
Medium/High), aangestuurd via `fan_mode`. Wilfried wil daarnaast zijn CV
(centrale verwarming) laten meeregelen. De CV-thermostaat (zie screenshot
"Woonkamer thermostaat") kent alleen **Verwarmen/Uit** en een **setpoint**; geen
standen, geen fan mode. Dat is fundamenteel eenvoudiger dan de Eurom, maar vraagt
een eigen aansturing.

Tegelijk wil Wilfried dat de "fan mode"-aanpak van de Eurom generiek wordt, met
de aanname dat elke kachel met fan mode zich hetzelfde gedraagt (dezelfde vier
standen, dezelfde manier van aansturen). Dit document behandelt beide punten,
omdat de CV-toevoeging de eerste gelegenheid is om die knip te maken.

## Hoe VCC nu in elkaar zit (voor zover relevant)

- `Controller` (`controller.py`) is de staatsmachine: mode (Off/Auto), preset
  (Comfort/Eco), manual power (fan mode), target, hold ("hand control"),
  veiligheids-afschakeling (overshoot, heater-limiet).
- `core/band.py`: band-regeling. Zet `delta` (target − kamer) om in een stand
  (off/low/medium/high) met vaste percentages **0/40/60/100** en hysterese.
  Deze percentages en standnamen zijn op dit moment overal hard aangenomen
  (`STAGE_PERCENT`, `STAGES` in `core/band.py`).
- `core/learn.py`: leren van het basisvermogen (% per °C verschil met buiten,
  per 2 °C-buitenband, halfwaardetijd 7 dagen) + Kp-correctie + langzame
  integrator. Levert een gewenst percentage.
- `Executor` (ook in `core/learn.py`): zet een percentage om in **blokken van
  twee aangrenzende standen** (bv. 20 min High / 10 min Low per blok van 30
  min) — dit is nodig omdát de Eurom alleen discrete standen kent. Dit is de
  kern van wat bij een setpoint-apparaat **niet** nodig is: dat regelt zelf
  continu naar een setpoint.
- `measuring.py` (`Measurement`): kamertemperatuur als gewogen gemiddelde van
  sensoren, of geschat uit de kachelsensor minus de geleerde "lead" (voorloop
  van de kachelsensor op de kamer, per stand, met een tijdconstante
  `lag_minutes`). Ook de buitentemperatuur-opname.
- `feedback.py` (`FeedbackMonitor`): bevestigt dat het fysieke apparaat de
  gevraagde stand ook echt heeft overgenomen, en herkent *fysieke* wijzigingen
  (iemand draait aan het apparaat zelf) om "hand control" te starten.
- `panel_shc.py`: alleen-lezen koppeling met Smart Heating Control (en
  vergelijkbare schedulers): die stuurt altijd via standaard
  `climate.set_temperature` / `set_hvac_mode`, nooit via fan mode rechtstreeks.

Herbruikbaar voor een CV-regeling, ongewijzigd of bijna ongewijzigd:
- Kamersensor-groep + gewichten/correcties (`measuring.py`).
- Buitentemperatuur-opname en de band-indeling per 2 °C (`outdoor_band` in
  `core/learn.py`).
- Hold/"hand control"-logica wanneer iemand de CV-thermostaat zelf bedient.
- Veiligheidsgrenzen (max overshoot) — de heater-limiet (kachelsensor-cutoff)
  niet, want een CV-thermostaat heeft meestal geen aparte "kachelsensor"-uitlezing.
- De SHC-koppeling (alleen-lezen weergave) ongewijzigd, want SHC praat toch al
  met de standaard `climate`-services.
- De verstoringsdetectie in `Learner` ("warmte stijgt zonder dat de kachel
  aanstaat → andere warmtebron, leren pauzeren") — nuttig als er een kachel
  én een CV in dezelfde ruimte zijn: elk moet leren met de ander als "storing".

Niet herbruikbaar, specifiek voor standen-apparaten:
- `core/band.py` se standen/percentages en hysterese-automaat.
- `Executor`/blokken-planning (PWM tussen twee standen).
- `FeedbackMonitor`'s fan-mode-bevestiging en de "fan drift"-detectie.
- De aanname in README dat een setpoint naar het apparaat sturen het apparaat
  in zijn eigen Auto zet ("Why no setpoint is sent") — dat is Eurom-specifiek
  gedrag, een CV-thermostaat moet juist wél een setpoint krijgen.

## Voorstel: twee "actuator-strategieën" naast elkaar

In plaats van één Controller die overal vanuit gaat dat het doel een stand is,
een onderscheid invoeren tussen **hoe het vermogen wordt gevraagd**:

1. **Stage-aansturing** (huidig gedrag, hernoemd/generiek gemaakt): het
   onderliggende apparaat kent discrete standen via `fan_mode`. Band-regeling,
   leren-met-Executor-blokken en fan-feedback blijven zoals nu, maar met de
   standnamen/percentages als instelling per apparaat in plaats van
   hardcoded `STAGE_PERCENT`, zodat een andere kachel met andere standen
   (bv. maar 3 standen, of andere vermogensverhoudingen) ook past. Aanname die
   we voorstellen te expliciteren en instelbaar te maken (zie open vraag 1):
   **elke kachel met fan mode heeft dezelfde vier standen off/low/medium/high
   in dezelfde verhouding (0/40/60/100 %) tenzij anders ingesteld.**
2. **Setpoint-aansturing** (nieuw, voor de CV): het onderliggende apparaat kent
   alleen Verwarmen/Uit + setpoint en regelt zelf continu. VCC hoeft dus geen
   percentage naar een stand te vertalen. Wat overblijft:
   - Mode: Verwarmen zodra er een tekort is en verwarmen is toegestaan, anders
     Uit (vergelijkbaar met de huidige `heating_permitted`/overshoot-logica,
     zonder de kachel-limiet).
   - Setpoint: in de eenvoudigste vorm gewoon de virtuele target doorzetten
     (1:1), want de CV-thermostaat regelt zelf de laatste meters naar zijn
     setpoint. Dat is vergelijkbaar met het bestaande "1:1 passthrough" bij de
     Eurom, maar dan als hoofdstrategie in plaats van uitzondering.
   - Optioneel, hergebruik van wat er al is: **anticipatie**. VCC leert nu al
     een voorloop/tijdconstante (`lead_*`, `lag_minutes`) om te weten hoe lang
     een kachel erover doet om de kamer te beïnvloeden. Voor een CV kan een
     vergelijkbaar, veel eenvoudiger mechanisme het setpoint iets eerder of
     iets hoger zetten dan strikt nodig (bijvoorbeeld bij een geplande
     temperatuurverhoging), zodat de kamer op tijd op temperatuur is. Dit is
     geen harde eis voor een eerste versie.
   - Leren van basisvermogen (% per °C) heeft bij een setpoint-apparaat geen
     directe betekenis (er wordt geen percentage gevraagd). Wat wel zinvol
     blijft: per-ruimte/ per-buitenband bijhouden *hoeveel eerder* het setpoint
     omhoog moet voor dezelfde aankomsttijd — maar dat is nieuw werk, geen
     hergebruik van `core/learn.py` as-is.

Beide strategieën delen: Controller-basis (mode/target/hold/notify/sidebar),
`Measurement` (kamer + buiten), `FeedbackMonitor` voor zover het generieke
fysieke-wijziging-detectie betreft (iemand verandert setpoint of mode op het
CV-apparaat zelf → hand control, net als nu bij de Eurom), en de SHC-koppeling.

Concreet stel ik voor een `backend`-abstractie in te voeren (naam voorlopig),
gekozen bij het toevoegen van een apparaat in de config flow: **Stage-kachel
(fan mode)** of **Setpoint-thermostaat (CV)**. De Controller roept een kleine
interface aan (`desired power → commando's`) die per backend anders is
ingevuld; de rest (mode, target, hold, veiligheid, sensoren, SHC) blijft één
pad.

## CV en kachel samen in één ruimte

Wilfried noemt dat kachel én CV in dezelfde ruimte kunnen voorkomen. Voorstel:
dit laten we in eerste instantie **twee onafhankelijke VCC-apparaten** zijn die
toevallig dezelfde kamersensoren gebruiken, met:
- de bestaande storingsdetectie (`Learner`'s "andere warmtebron") die al
  precies dit scenario dekt voor de kachel die leert;
- een eenvoudige prioriteitsregel zodat ze elkaar niet opjagen (bv. CV is de
  basislast, kachel bijverwarmen alleen onder een eigen drempel) — dit is een
  open vraag, zie hieronder, en geen dag-1-vereiste.

Een losse, aparte "meta-regelaar" die kachel en CV gezamenlijk optimaliseert is
bewust *niet* het voorstel voor nu: te complex voor wat terugverdiend wordt,
en lastig te doorzien in de sidebar.

## Nieuw vs. bestaand project

Gegeven de omvang (nieuwe backend-abstractie, nieuwe config-flow-stap, nieuwe
sidebar-weergave voor een eenvoudiger apparaat, eventueel nieuwe integratienaam
na de aankomende beta-naamswijziging) stel ik voor dit **in dezelfde repo en
dezelfde integratie** te bouwen zodra de naamswijziging naar "Virtual Climate
Controller" is doorgevoerd, niet als apart project: de twee delen heel veel
infrastructuur (sensoren, hold, SHC, sidebar, opslag) en gebruikers willen
waarschijnlijk kachel én CV in hetzelfde dashboard. Een apart thread voor de
uitwerking/bouw (zodra akkoord) is wel zinvol om dit ontwerp-thread overzichtelijk
te houden.

## Open vragen voor Wilfried

1. **Generieke fan-mode-aanname.** Klopt het dat we voor *alle* kachels met fan
   mode mogen aannemen: altijd exact de vier standen off/low/medium/high, in
   de verhouding 0/40/60/100 %? Of moet dat per apparaat instelbaar worden
   (aantal standen, percentages)? Dat scheelt nogal in de omvang van de
   generalisatie.
2. **CV-setpoint: 1:1 doorzetten of eigen regelmarge?** Is "gewoon de virtuele
   target doorzetten aan de CV-thermostaat, CV regelt zelf" voldoende, of wil
   je dat VCC een eigen correctie/anticipatie op het setpoint toepast (sneller
   opstoken, voorverwarmen voor een geplande verhoging)? Dat laatste is meer
   bouwwerk en vraagt een eigen, nieuw leermodel (niet het bestaande
   percentage-gebaseerde).
3. **Kachel + CV in dezelfde ruimte.** Volstaat "ieder apparaat regelt
   onafhankelijk, met de bestaande storingsdetectie", of wil je een
   prioriteit/samenwerking (bv. CV is basis, kachel alleen bijverwarmen boven
   een eigen drempel, of juist andersom)?
4. **Naamswijziging.** Je noemt dat je de naamswijziging (Eurom Virtual Climate
   → Virtual Climate Controller) en je eigen CV tegelijk aanpakt. Wil je dat we
   de naamswijziging eerst afronden en releasen, en de CV-regeling daarna als
   volgende stap? Of beide in dezelfde beta-cyclus?
5. **Welke CV-thermostaat-integratie(s)?** Werkt de "Woonkamer thermostaat" via
   een specifieke HA-integratie (bv. Honeywell, Nest, generieke CV-regelaar)?
   Zijn er bijzonderheden (minimum-stapgrootte van het setpoint, een aparte
   "boiler aan/uit"-entiteit naast de thermostaat) die de aansturing beïnvloeden?

## Niet in scope van dit voorstel

- Er wordt in deze fase niets gebouwd: config flow, entiteiten en sidebar
  blijven ongewijzigd tot akkoord op bovenstaande vragen.
- Testdata-afronding en het dashboard-compacter-maken worden in aparte threads
  opgepakt (zie project-chat), niet hier.

## Vervolg

Zie [`docs/roadmap.md`](../roadmap.md) voor waar dit in de planning staat.
