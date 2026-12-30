"""Huis-energie stap 3: Eurom-terugschakelvolgorde bij stroomoverbelasting (zie
docs/design/cv-ketelsturing-opentherm.md's Beslissing 10 en "Huis-energie"-sectie).

Pure rantsoenering: gegeven een maximum vermogen (Watt) en een lijst aanvragen met
elk een prioriteit, krijgt de hoogste prioriteit (= laagste getal) eerst zijn aanvraag,
en wordt de rest verdeeld over de lagere prioriteiten. Binnen één prioriteit wordt
eerlijk verdeeld (zie _fair_share), niet meer "de eerste krijgt alles".
Geen limiet (None) betekent dat iedereen zijn volle aanvraag krijgt - de veilige default
totdat de eigenaar een echt maximum instelt, nooit een geraden ampèragewaarde.
"""


def allocate_house_power(requests, house_max_watts):
    """requests: iterable of (key, priority, requested_watts) or (key, priority, requested_watts,
    levels). A lower priority number goes first: every level is granted before the next level
    gets anything.

    Within one priority level the budget is shared out fairly (max-min): each request gets an
    equal share, and what a small request leaves over goes to the others. Equal priority (the
    default 0 for everyone) therefore no longer means the first heater takes everything
    (keuze 2, de eigenaar 2026-12-26).

    When every request in a level carries its levels (the watts a heater can use in whole steps,
    starting at 0), that level is shared out in whole steps instead (_stepped_share), so a fair
    split below one step does not leave everybody with nothing.

    Returns a dict key -> allowed_watts (<= requested_watts for that key).
    """
    requests = list(requests)
    if house_max_watts is None:
        return {item[0]: item[2] for item in requests}

    tiers = {}
    for item in requests:
        key, priority, requested = item[0], item[1], item[2]
        levels = item[3] if len(item) > 3 else None
        tiers.setdefault(priority, []).append((key, requested, levels))
    allowed = {}
    remaining = float(house_max_watts)
    for priority in sorted(tiers):
        budget = max(0.0, remaining)
        tier = tiers[priority]
        if all(levels is not None for _key, _requested, levels in tier):
            granted = _stepped_share(tier, budget)
        else:
            granted = _fair_share([(key, requested) for key, requested, _levels in tier], budget)
        allowed.update(granted)
        remaining = budget - sum(granted.values())
    return allowed


def _stepped_share(items, budget):
    """Verdeling in hele stappen. items: [(key, requested, levels)]; levels zijn de vermogens
    (kosten) die deze kachel kan gebruiken, met 0 erbij. Een kachel krijgt nooit meer dan hij
    vraagt, en alleen een stap die in wat er over is past.

    Telkens krijgt de kachel met de minste toekenning de eerstvolgende stap, zolang die nog
    past. Bij 36 kachels die Low (660 W) willen en 21100 W beschikbaar: 31 krijgen Low en 5
    blijven uit (31 × 660 = 20460 W). Eerlijk verdelen in watt gaf 586 W aan iedereen, en dan
    krijgt niemand Low. Gelijke toekenningen gaan naar de volgorde van de lijst.
    """
    granted = {key: 0.0 for key, _requested, _levels in items}
    left = max(0.0, budget)
    while True:
        best = None
        for key, requested, levels in items:
            current = granted[key]
            step = next(
                (watts for watts in sorted(levels) if watts > current + 1e-9 and watts <= (requested or 0.0) + 1e-9),
                None,
            )
            if step is None or step - current > left + 1e-9:
                continue
            if best is None or current < best[1] - 1e-9:
                best = (key, current, step)
        if best is None:
            return granted
        key, current, step = best
        granted[key] = step
        left -= step - current


def _fair_share(items, budget):
    """Max-min eerlijke verdeling (water vullen): items is [(key, requested)], budget is de totale
    ruimte. Het kleinste verzoek krijgt eerst het gelijke deel van wat er nog is; wat het niet
    nodig heeft, gaat naar de rest. Geeft {key: toegekend}, nooit meer dan gevraagd of dan wat er is."""
    granted = {}
    left = max(0.0, budget)
    ordered = sorted(items, key=lambda item: max(0.0, item[1] or 0.0))
    for index, (key, requested) in enumerate(ordered):
        share = left / (len(ordered) - index)
        grant = min(max(0.0, requested or 0.0), share)
        granted[key] = grant
        left -= grant
    return granted
