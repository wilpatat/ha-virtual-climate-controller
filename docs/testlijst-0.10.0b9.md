# Testlijst beta 0.10.0b9 (eigen Home Assistant)

Voor de eigenaar: wat je in je eigen HA kunt controleren na de update. Gebruik geen echte namen of
entity-id's in meldingen; beschrijf wat je ziet ("de Bijkeuken", "een radiator zonder kraan").

## Vóór je begint

1. Zet in HACS de schakelaar **Pre-release** van deze integratie aan (Instellingen → Apparaten en diensten → HACS).
2. Update naar **0.10.0b9** en herstart Home Assistant.
3. Herlaad het VCC-paneel. Er mag geen melding "herstart nodig" staan.

## Algemeen

- [ ] Het paneel toont versie 0.10.0b9, en de melding over een herstart verschijnt niet.
- [ ] Huis, elke ruimte en de knoppen werken zoals voorheen (geen lege of kapotte kaarten).

## Ruimte-detail: Optimalisatie (#159)

- [ ] Bij een ruimte met geleerde waarden staan de tabel en de grafiek elk in een eigen kader, met een kop.
- [ ] De grafiek heeft as-titels ("buitentemperatuur (°C)" en het verliesgetal) en een legenda.
- [ ] Een band met weinig periodes krijgt de tekst "weinig periodes" en een stippellijn.
- [ ] Een band met veel periodes heeft een grotere stip dan een band met weinig periodes.

## Ruimte-detail: Regelpad en invloed per apparaat (#161, ronde 2)

- [ ] Het Regelpad toont per apparaat de stappen Mengen, Uitvoeren en Effect, elk inklapbaar met één regel.
- [ ] Elk apparaat toont één regel "Invloed op de ruimte": wat het vraagt, wat het na voorrang krijgt, en de stand.
- [ ] Bij een apparaat zonder beslissing staat "nog geen beslissing".

## CV-overzicht: radiatoren zonder kraan (#162, #164)

- [ ] Ga naar Ruimte-instellingen van een ruimte en typ bij **Radiatoren zonder kraan** een naam.
- [ ] De radiator verschijnt in het CV-overzicht naast de radiatoren met kraan, grijs (geen kraan, geen
      vraag), in dezelfde grootte. Staat de verwarming aan, dan krijgt hij de kleur van de vraag van die ruimte.
- [ ] Twee radiatoren staan naast elkaar; een derde komt op een tweede rij binnen dezelfde kaart.

## Wizard: radiator zonder kraan toevoegen (#164)

- [ ] Apparaat toevoegen → soort **Radiator zonder kraan (alleen naam)**: vraagt een naam en een bestaande ruimte.
- [ ] Zonder naam komt er een melding; een naam die al in die ruimte staat wordt geweigerd.
- [ ] Na het toevoegen staat de radiator in de ruimte-instellingen en in het CV-overzicht.

## Wizard en knop "Kraan koppelen" (#164)

- [ ] Bij een radiator zonder kraan staat de knop **Kraan koppelen**. De wizard opent als CV-kraan, met de naam al ingevuld.
- [ ] Na het toevoegen van de kraan verdwijnt de radiator uit de lijst zonder kraan.
- [ ] Bij een CV-kraan of CV-thermostaat in de wizard staat het veld **Naam (optioneel)**; de naam wordt de titel.
- [ ] Alleen met een echte kraan testen. Heb je die nog niet, sla deze twee punten over en meld het.

## Huis-netwerk: elektrische verwarming (#163)

- [ ] De elektra-kaart staat in dezelfde lijn en hetzelfde kader als de CV-weergave, met de titel
      "ELEKTRISCHE VERWARMING" en de rijen eronder.

## Regressie: CV-kraan en SAT (#160, #145)

- [ ] Een CV-kraan of CV-thermostaat die VCC een doel laat zetten, blijft op "VCC regelt". Na het zetten
      verschijnt er geen "Terug naar de ruimte"-knop (de echo van het eigen setpoint telt niet als handmatig).
- [ ] De ketelkaart verschijnt zodra SAT, een ketelveld of gas gekoppeld is onder Huis → Instellingen.

## Instellingen opslaan (V29, V30; b8)

- [ ] Wijzig een waarde in Instellingen: die wordt gemarkeerd als "niet opgeslagen".
- [ ] Klik op Opslaan: de markering verdwijnt, en je blijft op dezelfde plek.
- [ ] Verlaat de kaart met een ongeslagen wijziging: het paneel vraagt Opslaan, Negeren of Annuleren.

## Meldingen

Heb je iets gevonden? Noteer: welk scherm, wat je deed, wat je verwachtte, wat er gebeurde, en of het
na een herlaad van het paneel blijft. Een screenshot zonder echte namen is genoeg.
