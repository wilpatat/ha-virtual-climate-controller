# Dashboard-richtlijnen (VCC-paneel)

Regels voor elke wijziging aan het zijpaneel (`frontend/vcc-panel.js`). Zo blijft het paneel overal hetzelfde. Wijk je ervan af, zeg dan in de PR waarom.

![Overzicht met ruimtebalk en het plaatje van de woonkamer](images/panel-overzicht.png)

## 1. Navigatie
- **Ruimtebalk bovenaan.** Elke Home Assistant-ruimte met een kachel is een knop met naam, gemiddelde kamertemperatuur, standen en het aantal kachels. Eén klik wisselt van ruimte; de keuze wordt onthouden.
- De ruimte van een kachel is de ruimte van het VCC-apparaat, anders die van de kachel. Wijzigen kan in *Bediening → Ruimte* (zet de ruimte van het VCC-apparaat, net als *Apparaten* in HA). Kachels zonder ruimte staan onder *Zonder ruimte*, achteraan.
- **Tabbladen onder de balk** blijven: Overzicht, Regelpad, Optimalisatie, Sensoren, Instellingen, SHC-koppeling. Elk tabblad toont alleen de kachels van de gekozen ruimte, elk als inklapbaar blok.
- Geen terugknop nodig: de balk is altijd zichtbaar (sticky).

## 2. Kaarten en blokken
- Alles is een **inklapbaar blok** (`_sec`) met een titel en een samenvatting van één regel, zodat je ingeklapt toch het belangrijkste ziet.
- Kerngetallen staan in **kaarten**: titel (klein, grijs), groot getal, één regel uitleg eronder. Hooguit vier naast elkaar; op een telefoon twee.
- Gebruik de laagkleuren van het regelpad: meten blauw, beslissen paars, mengen geel, uitvoeren groen, effect rood (`layer-*`).

## 3. Uitleg in gewone taal
- Elk tabblad begint met **In gewone taal**: wat er nu gebeurt en **waarom**, in hele zinnen.
- Leg uit waarom een regel bestaat, niet alleen wat hij doet (bijvoorbeeld: waarom 3 metingen, waarom een rustige periode een half uur is).
- Niet te kort: liever drie duidelijke zinnen dan één vage. Formules, ruwe getallen en logs staan **ingeklapt** eronder, nooit weggelaten.
- Getallen in uitleg moeten kloppen met de code (`core/`). Controleer ze; verzin geen drempels.

## 4. Grafieken
- Tijdgrafieken hebben altijd: bereikknoppen **Laatste uur, 4, 6, 12 en 24 uur** plus **Eigen periode**, de zoombalk (+ − ◀ ▶, Hele periode), de schuifbalk eronder, slepen om in te zoomen, hover en vastzetten van de tooltip, en legenda-knoppen die een lijn verbergen.
- Andere grafieken (zoals *Warmte nodig per buitentemperatuur*) hebben een vaste legenda, assen met eenheden en een zin eronder die zegt hoe je hem leest.
- Grafieken zijn SVG op pixelbreedte (`_chartWidth()`) en schalen mee met de breedte.

![Warmte nodig per buitentemperatuur](images/panel-leren-warmte.png)

## 5. Plaatjes
- Het **ruimteplaatje** is een doorsnede van één ruimte: kachels met hun meting en stand (golfjes: 1 Low, 2 Medium, 3 High), hoeveel elke kachel te warm meet, de geschatte kamer, het doel, buiten en het warmteverlies (pijlen door de muur, dikker bij meer verlies, met het geleerde verlies). Geen heel huis.
- Elk onderdeel van een plaatje toont details bij aanwijzen, tikken of focus (toetsenbord). Tikken zet ze vast, tikken ernaast sluit. De details blijven open als de pagina ververst.
- Bewegingen stoppen bij `prefers-reduced-motion`. Elk plaatje heeft een `aria-label`.
- Instellingen krijgen een plaatje als dat de keuze duidelijker maakt: de **schaal** voor de drempels en de **vermogensbalken** per stand. Ze werken bij tijdens het typen.

![Drempels als schaal rond het doel](images/panel-instellingen-schaal.png)

## 6. Kleuren
- Gebruik de CSS-variabelen bovenin `STYLE`: `--vcc-room` (kamer), `--vcc-eurom`, `--vcc-target` (doel), `--vcc-forecast`, `--vcc-without`, `--vcc-requested`, `--vcc-delivered` (geleerd/gedaan), `--vcc-low/medium/high` (standen), en `--vcc-wall/inside/ground` voor plaatjes.
- Altijd ook leesbaar in het donkere thema: kleur via HA-variabelen of `color-mix` met `--card-background-color`, geen vaste witte vlakken.

## 7. Woorden
- **Te warm gemeten** (EN *reads too warm*): hoeveel de meter in de kachel hoger aangeeft dan de kamer omdat hij de kachel voelt. Niet "voorsprong".
- **Kamer, geschat**: kachelmeting min te warm gemeten, of de kamersensor(groep).
- **Rustige periode**: een half uur waarin VCC zuiver kan meten. **Ingrijpfactor**: hoeveel het geleerde meebeslist.
- Standen heten Uit, Low, Medium, High, Automatisch. Een nieuw begrip krijgt de eerste keer een korte uitleg.

## 8. Per kachel
- Geleerde waarden (verliesgetal, te warm gemeten), vermogen per stand, naijltijd, de ingrijpfactor en de harde grens horen bij **één kachel**: er kan later een bij komen.
- Gedeelde instellingen staan apart met de melding dat opslaan voor alle kachels geldt.

## 9. Taal
- Nederlands is de brontekst. Elke tekst gaat via `t()` of ``T`…` ``; de Engelse tekst staat in `EN`. Na een wijziging mag het controlescript geen ontbrekende sleutels melden en mag de Engelse pagina geen Nederlandse woorden tonen.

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

## 11. Testen en plaatjes
- Test in de demo met nepdata: NL en EN, telefoon (390 px) en laptop (1100 px), licht en donker, zonder fouten in de console en zonder horizontaal scrollen.
- Screenshots in `docs/images/` gebruiken **alleen demodata**: geen echte namen, ruimtes, entiteiten of metingen van een gebruiker.
