# Setpoint-thermostaten (CV) in VCC: ontwerp en open vragen

Status: **akkoord op de open vragen, nog niet gebouwd**. Dit document legt vast
wat er is onderzocht zodat de keuzes en aannames navolgbaar zijn. Bouwen start
pas na de naamswijziging naar Virtual Climate Controller (zie
[`docs/ROADMAP.md`](../ROADMAP.md)).

De CV-thermostaat is `climate.woonkamer_thermostaat` (voorbeeldnaam), een Tado-thermostaat
via Matter.

## Aanleiding

VCC regelt vandaag een Eurom-kachel: een apparaat met discrete standen (Off/Low/
Medium/High), aangestuurd via `fan_mode`. De gebruiker wil daarnaast zijn CV
(centrale verwarming) laten meeregelen. De CV-thermostaat (zie screenshot
"Woonkamer thermostaat") kent alleen **Verwarmen/Uit** en een **setpoint**; geen
standen, geen fan mode. Dat is fundamenteel eenvoudiger dan de Eurom, maar vraagt
een eigen aansturing.

Tegelijk is gevraagd dat de "fan mode"-aanpak van de Eurom generiek wordt, met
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
   - Setpoint: **vooruitsturen is akkoord** — VCC mag het setpoint dat het
     écht naar de CV-thermostaat stuurt afwijken van wat de kaart (en de
     gebruiker) als target ziet, bijvoorbeeld eerder of hoger zetten om de
     kamer op tijd op temperatuur te krijgen. Belangrijk ontwerppunt: de
     thermostaat-kaart blijft de **virtuele** target tonen (wat de gebruiker
     heeft ingesteld), niet het intern verstuurde, mogelijk afwijkende
     setpoint. Dat is dezelfde scheiding die er nu al is tussen `target` (virtueel)
     en wat er daadwerkelijk naar het fysieke apparaat gaat.
   - Hergebruik van wat er al is: VCC leert nu al een voorloop/tijdconstante
     (`lead_*`, `lag_minutes`) om te weten hoe lang een kachel erover doet om
     de kamer te beïnvloeden. Voor de CV is een vergelijkbaar, eenvoudiger
     mechanisme het idee: leer per buitenband hoeveel eerder/hoger het
     setpoint moet om op tijd aan te komen. Dit is nieuw leerwerk (geen
     percentage-gebaseerd advies zoals nu), en kán in een latere stap: de
     eerste versie mag ook simpelweg 1:1 doorzetten en de anticipatie later
     toevoegen zonder dat de kaart/entiteit-interface verandert.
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

Op dit moment is dit **niet aan de orde**: elke VCC-config entry regelt één
fysiek apparaat, en er is (nog) geen ruimte met zowel een kachel als
een CV die allebei door VCC geregeld worden. Voor nu dus **twee onafhankelijke
VCC-apparaten**, elk met zijn eigen regeling, die toevallig dezelfde
kamersensoren kunnen gebruiken. De bestaande storingsdetectie (`Learner`'s
"andere warmtebron") dekt al dat een kachel die leert, pauzeert zodra de kamer
warmt terwijl de kachel zelf uit staat (bijvoorbeeld omdat de CV warmt).

Een samenwerking die weet "in deze ruimte staat ook nog een andere warmtebron"
en daar actief op afstemt, komt pas in beeld zodra er **thermostaatkranen**
(TRV's) bijkomen — dat is latere richting, geen onderdeel van dit voorstel. Een
aparte "meta-regelaar" die kachel en CV gezamenlijk optimaliseert is dus nu
bewust niet het plan.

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

## Bijgesteld 2026-12-14: continue 0–100 %-vraag per ruimte, niet vaste standen

Punt 1 hieronder (akkoord 2026-12-09, vaste standen, niet instelbaar) is **vervangen**
door een besluit met een bredere reden dan alleen "instelbaar maken": de ruimte
(zie [room.py](../../custom_components/virtual_climate_controller/room.py) en
fase 2 van het ontwikkelplan) moet straks een "gezamenlijke vraag" kunnen
berekenen over apparaten van verschillende types heen (een Eurom-kachel, een
radiatorkraan, een CV-thermostaat). Vaste Eurom-standen (0/40/60/100 %) zijn
geen eenheid die een kraan of een CV betekenisvol kan uitdrukken: "high" betekent
niets voor een apparaat dat geen standen kent.

**Nieuw besluit:** de generieke eenheid tussen apparaat-types is een continue
**vraag van 0–100 %** (hoeveel van "vol verwarmen" dit apparaat nu zou moeten
leveren om de ruimte op doel te krijgen) — niet een van vier vaste standnamen.
Band-regeling en het leermodel (`core/learn.py`) berekenen dit getal al
precies zo; wat verandert is dat élke backend, niet alleen "stage", dit getal
als zijn eigen vraagsignaal krijgt en zelf vertaalt naar zijn eigen aansturing:

- **Stage** (Eurom e.d.): vertaalt de vraag zelf naar zijn eigen standen via
  de bestaande Executor-blokkenplanning (20 min High/10 min Low enz.) —
  ongewijzigd gedrag, alleen het getal dat erin gaat heet nu "vraag", niet
  "band- of leer-percentage van déze kachel specifiek".
- **cv_zone** (radiatorkraan): krijgt dezelfde 0–100 %-vraag, maar vertaalt
  die naar een continu setpoint in plaats van blokken van standen — dit is
  nieuw (vandaag nog 1:1 doorgifte, zie "Setpoint-aansturing" hieronder).
- **Setpoint** (CV-thermostaat): hetzelfde, continu setpoint i.p.v. standen.

Dit maakt óók gezamenlijk leren per ruimte (fase 4b van het ontwikkelplan)
eenvoudiger: een gedeelde Learner kan voortaan één 0–100 %-vraag per ruimte
leren combineren, in plaats van optelsommen van onvergelijkbare
apparaat-specifieke percentages.

## Bijgesteld 2026-12-14 (vervolg): de ruimte leert, het apparaat vertaalt

Verder aangescherpt, direct naar het einddoel gebouwd (niet via een veilige
tussenstap met een vaste marge, op nadrukkelijk verzoek: "soms kan je te
veilig doen maar moeten we 6 keer verbouwen?"):

- **De ruimte leert** hoeveel warmte ze nodig heeft: warmteverlies per
  buitenband. Dit is nu letterlijk één gedeelde `Learner`
  (`core/learn.py`) per `Room` ([room.py](../../custom_components/virtual_climate_controller/room.py)),
  in plaats van elk apparaat zijn eigen Learner. Veilig om te delen zonder
  nieuwe wiskunde: de bestaande storingsdetectie ("een ander apparaat in de
  ruimte is aan het verwarmen") zorgt er al voor dat de gedeelde Learner
  alleen waarnemingen binnenkrijgt van het ene apparaat dat op dat moment
  echt verwarmt — nooit een optelsom van twee apparaten tegelijk, dus geen
  nieuw "combineer meerdere apparaten" vraagstuk.
- **Het apparaat kent zijn eigen gedrag**: een eigen `Advisor` (kp/ki, zijn
  eigen trage correctie) blijft per apparaat, omdat verschillende apparaten
  redelijkerwijs verschillend snel mogen reageren. Stage (Eurom) vertaalt de
  gedeelde vraag naar zijn eigen standen via de bestaande Executor,
  ongewijzigd. Setpoint/cv_zone vertalen de vraag voortaan naar een continu
  setpoint boven de virtuele target (`Controller._anticipation_boost`):
  `vraag % × anticipation_max` — een vaste, ingestelde veiligheidsgrens
  (standaard 2 °C) die nooit overschreden wordt, ook niet door een extreme
  of vroege schatting. Dit is de enige vaste grootheid in het hele model;
  alles ervoor (de vraag zelf) is geleerd.
- **De ruimte verdeelt nog niet slim**: elk apparaat in de ruimte krijgt
  vandaag dezelfde 0–100 %-vraag en vertaalt die zelf. Een apparaat met
  weinig vermogen compenseert dan vanzelf weinig. Echt verdelen naar
  capaciteit ("de kraan dekt het al, dus de Eurom blijft uit") is een
  bewuste volgende stap bovenop dit fundament, geen verbouwing ervan.
- **Toekomstige huislaag**: boven de ruimte komt ooit een huislaag die
  gedeelde bronnen (bijvoorbeeld de ketel) over meerdere ruimtes verdeelt.
  De ruimtelaag hierboven is er bewust zo op ingericht dat die huislaag er
  later bovenop kan: elke ruimte heeft al een eigen, in zichzelf consistente
  0–100 %-vraag te geven aan zo'n hogere laag, zonder dat de ruimtelaag zelf
  hoeft te veranderen. Zie het ontwikkelplan voor deze fase.

Migratie: het bestaande, per-apparaat geleerde bestand blijft ongewijzigd op
schijf staan (back-up/herstel als het apparaat ooit de ruimte verlaat); de
ruimte start met een eigen, lege geleerde-waarden-opslag
(`virtual_climate_controller_room_<area_id>_learned`) in plaats van die van
het eerste apparaat over te nemen — eenvoudiger en veiliger dan combineren,
op de koop toe genomen dat een net gegroepeerde ruimte opnieuw moet inleren.

## Beantwoorde vragen (akkoord, 2026-12-09, zie bijstelling hierboven voor punt 1)

1. ~~**Generieke fan-mode-aanname**: akkoord, voor nu vaste aanname off/low/medium/high
   op 0/40/60/100 %, niet per apparaat instelbaar.~~ Vervangen op 2026-12-14: zie
   "Bijgesteld" hierboven — continue 0–100 %-vraag per ruimte, elk apparaat
   vertaalt die zelf naar zijn eigen aansturing.
2. **CV-setpoint**: vooruitsturen mag. De kaart toont de virtuele target; VCC
   mag op de achtergrond een ander setpoint naar de CV sturen.
3. **Kachel + CV samen in één ruimte**: nu niet van toepassing (geen
   meerdere geregelde warmtebronnen per ruimte vandaag). Relevant wordt het
   pas zodra er thermostaatkranen (TRV's) bijkomen; dan moet VCC weten of een
   ruimte ook een elektrische kachel heeft, met als doel beide gezamenlijk het
   eindresultaat te laten halen. Dat is latere richting, geen onderdeel van dit
   voorstel.
4. **Volgorde t.o.v. naamswijziging**: CV-regeling komt **na** de
   naamswijziging.
5. **CV-integratie**: Tado-thermostaat via Matter,
   `climate.woonkamer_thermostaat`.

## Nog openstaand

- Of en hoe snel de anticipatie (vooruitsturen) een eigen leermodel krijgt, of
  dat de eerste versie 1:1 doorzet en dit later toevoegt — dit mag in de
  implementatiefase bepaald worden, geen blokkade voor starten.
- Matter/Tado-bijzonderheden (stapgrootte van het setpoint, eventuele aparte
  boiler-entiteit) worden bij de implementatie uitgezocht; vooralsnog geen
  reden om het ontwerp aan te passen.

## Niet in scope van dit voorstel

- Er wordt in deze fase nog niets gebouwd: config flow, entiteiten en sidebar
  blijven ongewijzigd tot na de naamswijziging.
- Testdata-afronding en het dashboard-compacter-maken worden in aparte threads
  opgepakt (zie project-chat), niet hier.

## Vervolg

Zie [`docs/ROADMAP.md`](../ROADMAP.md) voor waar dit in de planning staat.
