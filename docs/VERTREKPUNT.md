# Vertrekpunt na release 0.10.0

Stand per 24 december 2026. Dit document vervangt het bouwplan als startpunt voor het werk; de artifact
"VCC UI-ontwerp (fase 4e): gefaseerd bouwplan" is nog niet bijgewerkt.

## Stand

- **Release:** 0.10.0 staat op GitHub als "Latest" (`v0.10.0`). Dat kwam via `develop` → `main`, met
  de bèta 0.10.0b10 (PR #171) als voorstap. De merge van `develop` naar `main` (#173) is per ongeluk met
  squash gedaan; daarna is `main` met merge commit (#175) weer met `develop` verbonden. De inhoud van
  `main` en `develop` is gelijk.
- **Testlijst:** de lokale testlijst (`docs/testlijst-0.10.0b9.md`) staat niet meer in git. Die blijft op
  de schijf van de eigenaar.

## Gedaan sinds beta b8

| PR | Wat |
|---|---|
| #159 | Optimalisatie-kaart: tabel en grafiek elk in een eigen kader (variant A) |
| #160 | Echo van het eigen setpoint bij kraan en CV-thermostaat telt niet als handmatige wijziging |
| #161 | Per apparaat één regel met de invloed op de ruimte |
| #162 | CV-netwerk: radiatoren zonder kraan in beeld |
| #163 | Elektra-netwerk: zelfde lijn en compact kader als de CV-weergave |
| #164 | Kraan koppelen, naamveld in de wizard, actie bij een radiator zonder kraan |
| #165 | Hotfix: dubbele import van `vcc-regelpad.js` (het paneel laadde niet op develop) |
| #166 | CLAUDE.md: statusnotitie na de merges |
| #171 | Bèta 0.10.0b10: live paneel, gezondheidscheck, load balancing, README-opsplitsing |
| #172 | Versie 0.10.0 in manifest en paneel |
| #173 | Release 0.10.0 (develop → main), per ongeluk gesquasht |
| #175 | `main` terug in de geschiedenis van `develop` (merge commit) |

Eerder in deze ronde (al in b8): #145 tot en met #154, en #156 tot en met #158.

## Openstaand, in volgorde

1. **Testen in de eigen HA met 0.10.0** (eigenaar). Let op: entity-ID's hebben het voorvoegsel `virtual_`;
   dashboards en automatiseringen met de oude ID's moeten worden bijgewerkt. Bevindingen komen als
   nieuwe, kleine PR's.
2. **Gecontroleerd in de test-HA (24 december):** een onbereikbaar apparaat komt in de gezondheidscheck
   als rode bevinding "Apparaat niet bereikbaar" (de status is daarna weer hersteld). De primaire knop
   (Apparaat toevoegen, Opslaan, Volgende) had een volle vulling en is vlak gemaakt (PR #178).
   **Nog open:** de Engelse tekst is niet compleet: op het Huis- en het ruimte-scherm staan nog
   Nederlandse teksten zoals "Verwarmt nu", "Doorleren", "Alle sensoren…", "Historie" en "Huis"
   (richtlijn 12.11: elke tekst via `t()` met een Engelse sleutel). De rode tekst van de knop
   Gezondheidscheck bij een fout is een ontwerpkeuze die de eigenaar moet bevestigen.
3. **Ringen bewegen los van elkaar** (ontwerpkeuze van de eigenaar): nu krijgen beide ringen een doelstip
   op dezelfde hoek (zie `frontend/vcc-colors.js`). Wacht op een besluit van de eigenaar.
4. **Oude afbeeldingen in `docs/images/`** opruimen: alleen na akkoord van de eigenaar, want ze staan in
   oude changelog-regels.
5. **Bevindingen uit stap 1 verwerken**, elk in een eigen PR.
6. **Na v1.0 (planning):**
   - Opsplitsing van `vcc-panel-dev.js` in modules (fase 5). Dat haalt de grootste bron van conflicten weg.
   - Merge-queue op `develop`, of een extra CI-stap die een PR tegen de actuele develop test (admin-rechten nodig).
   - Bulk: alle ruimtes van een hoofdthermostaat in één keer voorzien. Het ontwerp staat lokaal
     (`docs/bulk-hoofdthermostaat`, commit c2e1d24, niet gepusht). Drie vragen zijn nog open: wat de
     hoofdthermostaat is, wat "voorzien" betekent, en welke ruimtes meedoen.

## Lokaal klaarliggend (niet gepusht)

- `docs/werkafspraak-prs` (9a58c92): werkwijze en planning in CLAUDE.md.
- `docs/bulk-hoofdthermostaat` (c2e1d24): ontwerp voor de bulk (zie hierboven).

## Werkwijze vanaf nu

1. Trunk-based: korte branches, één afgebakende stap per branch, bij voorkeur binnen een of twee dagen gemerged.
2. Maximaal één open PR die `vcc-panel-dev.js` raakt.
3. Vlak voor de merge: `develop` in de branch mergen (geen rebase, geen force-push), en de checks opnieuw draaien
   (pytest, node-tests, ruff, `node --check` op de frontendbestanden).
4. Onaf UI-werk achter een feature flag mergen.
5. De statusnotitie in CLAUDE.md wordt alleen bij een release bijgewerkt, in de release-PR.
6. Klaar werk dat niet direct weg kan, blijft lokaal als wachtrij met de gewenste volgorde.
7. Pushen en een PR openen alleen na akkoord van de eigenaar per stap, tenzij de eigenaar een release vraagt.
