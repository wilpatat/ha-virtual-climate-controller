# Vertrekpunt na beta 0.10.0b9

Stand per 24 december 2026. Dit document vervangt het bouwplan als startpunt voor het werk; de artifact
"VCC UI-ontwerp (fase 4e): gefaseerd bouwplan" is nog niet bijgewerkt.

## Stand

- **Beta:** 0.10.0b9, komt uit `develop` (release-PR, zie de PR-link in de chat). Daarna is de testlijst
  in [testlijst-0.10.0b9.md](testlijst-0.10.0b9.md) voor de eigen HA.
- **Eindrelease:** 0.10.0 (nog niet). Gaat via `develop` → `main`, met een merge-commit.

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
| dit PR | Versie 0.10.0b9, changelog, testlijst en dit vertrekpunt |

Eerder in deze ronde (al in b8): #145 tot en met #154, en #156 tot en met #158.

## Openstaand, in volgorde

1. **Testen in de eigen HA met 0.10.0b9** (eigenaar). De testlijst is de leidraad. Bevindingen komen als
   nieuwe, kleine PR's.
2. **Browsercheck gasmeter en OpenTherm-wizard** (Claude, in de test-HA). De test-HA heeft nog geen
   gasmeter-mock; die moet er eerst bij.
3. **"Kraan koppelen" end-to-end** in de test-HA. Vraagt een herstart van de test-HA door de eigenaar,
   zodat de extra mock-kraan geladen wordt.
4. **Bevindingen uit stap 1 verwerken**, elk in een eigen PR.
5. **Eindrelease 0.10.0** (eigenaar merget de release-PR van `develop` naar `main`).
6. **Na v1.0 (planning):**
   - Opsplitsing van `vcc-panel-dev.js` in modules (fase 5). Dat haalt de grootste bron van conflicten weg.
   - Merge-queue op `develop`, of een extra CI-stap die een PR tegen de actuele develop test (admin-rechten nodig).
   - Bulk: alle ruimtes van een hoofdthermostaat in één keer voorzien. Het ontwerp staat lokaal
     (`docs/bulk-hoofdthermostaat`, commit c2e1d24, niet gepusht). Drie vragen zijn nog open: wat de
     hoofdthermostaat is, wat "voorzien" betekent, en welke ruimtes meedoen.

## Lokaal klaarliggend (niet gepusht)

- `test/frontend-syntax-check` (8325854): test die elk frontendbestand met `node --check` controleert. Die
  is al gepusht als branch; de PR is nog niet geopend.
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
