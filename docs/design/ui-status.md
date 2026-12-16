# VCC-paneel: nulpunt 16 december 2026

Een momentopname van de stand van het dev-paneel-herontwerp (fase 4e,
`vcc-panel-dev.js` + `vcc-pipes.js`, branch `claude/vcc-ui-phase0-dev-panel`), zodat
niet elke keer het hele git-log en alle ronde-notities herlezen hoeven te worden om
te weten waar dit staat. Zie `docs/design/dashboard-pariteit.md` voor de gedetailleerde
pariteitsinventaris per onderdeel en `docs/dashboard-richtlijnen.md` sectie 12 voor de
vastgelegde ontwerpregels waar dit paneel tegen getoetst wordt.

## Wat er staat

**Fase 0-4** (schermstructuur): een lege shell, de ruimtelijst per verdieping met
ruimte-detail, het Huis-overzicht (CV-ketelkaart, aanvoer/retour-hoofdleiding,
inklapbare verdiepingen), de ruimte-detailkaart (basisinfo altijd zichtbaar + knoppenrij
i.p.v. losse uitklapkoppen) en de apparaatkaarten per `backend_kind`
(stage/setpoint/cv_zone).

**Ronde 1-12** (losse verbeterrondes na fase 4, chronologisch, kort):
1-6. Eerdere rondes (vóór dit document bestond, zie git-log/CLAUDE.md-geschiedenis voor
  het volledige verloop): Grafieken als eigen kaart i.p.v. achter een knop, de
  huidige zes-panelen-structuur (Bediening/Regelpad/Grafieken/Optimalisatie/Sensoren/
  Instellingen) in vaste volgorde i.p.v. een dialoogvenster, en de eerste losse
  styling-iteraties.
7. Popups teruggedraaid naar vensters-onder-de-rij (expliciet verzoek: "geen popups").
8. 2-koloms indeling voor instellingen/velden; room/house-priority-scheiding.
9-10. Diverse pariteit- en stijl-correcties; Grafieken-stap B/C.
11. Eerste grote kader-/kleurronde: totaalkader + kader-in-kader, periode-knoppen
  (6u/12u/hele periode) bij grafieken, Bediening/Regelpad/Sensoren per apparaat als
  vol-breedte blok met interne 2 kolommen, levendiger kleurenpalet, CV=rood/
  elektra=amber-consistentie, detailkaart-opschoning met echte sensordata.
12. Grootste ronde tot nu toe: een echte kleurbug (rode CV-vlam bij elektrisch-alleen
  verwarmen) gefixt met een nieuw, correct backend-veld (`heating_on`); knopstijl
  herzien naar wit-tekst + transparante kleurtint i.p.v. volle vulling, met een
  functie-kleurlogica (amber=stop, groen=aan, blauw=bediening, rood=reset); Huis-tab
  (Overzicht én Instellingen) in hetzelfde totaalkader als de ruimtepagina, inclusief
  een kader om de Overzicht/Instellingen-segmentknoppen zelf; een hoofdkaart-bug
  (vaste 320px-hoogte, leftover van een oudere layout) gefixt; invoervelden die buiten
  hun kader staken en een House-prioriteit-lijst met het veld ver van het label beide
  gefixt; statuswaarden-uitlijning naar een vast grid i.p.v. tekstlengte-afhankelijk
  centreren; echte data-reset (Leren/Kalibratie wissen) aangesloten op bestaande,
  tot dan toe ongebruikte backend-calls; een eigen grafiekperiode (van/tot) toegevoegd.

## Wat bewust anders is dan het oude paneel (`vcc-panel.js`)

Met uitdrukkelijk akkoord van de eigenaar (2026-12-15), **alleen voor dit dev-paneel**:
- De SHC-koppeling-tab vervalt (geen meerwaarde).
- Binnen Regelpad vervallen de uitklapbare "Rekenpad nu"-laagweergave en de
  Beslissingen-tijdlijn; de Stap B-samenvatting (gevraagd%/stand + laatste keuze) is
  hier dé Regelpad-weergave. Grafieken en geleerde data blijven wel volledig behouden.
- Het kleurenpalet is bewuster levendiger gemaakt (ronde 11) dan richtlijnen-sectie 6's
  oorspronkelijke paragraaf voor het oude paneel - zie richtlijnen-sectie 12.3 voor de
  nieuwe, voor dit paneel geldende kleurregel.
- De knopstijl (wit tekst + transparante kleurtint, functie-kleurlogica) is nieuw
  bedacht voor dit paneel, niet overgenomen uit het oude.
- Kaderstructuur (totaalkader, kader-in-kader) bestaat niet in het oude paneel.

## Wat openstaat

**Pariteit (zie dashboard-pariteit.md voor de volledige lijst) - bekend beperkt/ontbrekend:**
- Fase 5 (module-opsplitsing van `vcc-panel.js` zelf) is niet gestart - apart, voorzichtig
  traject, raakt 3665 regels productiecode zonder eigen rendertest.
- Backend-cijfers die het oude paneel ook niet had en die hier dus ook ontbreken, niet
  verzonnen: "verwarmingstijd vandaag", "vraagt warmte sinds [tijdstip]",
  "stookseizoen"-achtige cumulatieve tellers. Zou een nieuw backend-veld vergen
  (`panel_data.py`) voordat de UI het kan tonen - niet aangepakt in deze ronde.

**Audit-vragen:** zie `docs/design/dashboard-audit.md` voor de genummerde
keuzevragen die uit de toetsing tegen de ontwerpregels zijn gekomen.

## Vervolg van het plan

1. Pariteit met `vcc-panel.js` afronden (fase 4e zelf), inclusief de hierboven genoemde
   bewust-ontbrekende stukken expliciet afvinken of bewust laten vervallen.
2. De Huis-pagina uitbreiden met energie (gas/elektra), zodra daar backend-data voor
   is - nu nog niet gebouwd.
3. Pas na expliciet akkoord van de eigenaar: fase 6 (OpenTherm/SAT op echte hardware,
   zie `docs/design/cv-ketelsturing-opentherm.md`) en pas daarna fase 7, de cutover
   (dev-paneel vervangt `vcc-panel.js` als het enige paneel) - niet eerder, en niet
   zonder dat dit document en de pariteitsinventaris eerst "klaar" zeggen.

Geen git-tag gemaakt voor dit nulpunt, niets gepusht - dit document markeert alleen de
stand op 16 december 2026 voor intern gebruik.
