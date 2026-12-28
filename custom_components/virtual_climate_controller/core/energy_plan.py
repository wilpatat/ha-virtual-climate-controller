"""Uurplan met dynamische prijs en PV-opbrengst (pure functies, zonder Home Assistant).

Per uur vergelijken we de verwachte warmtevraag (kWh) met de PV-opbrengst (kWh) en de
stroomprijs (€/kWh). Het plan is advies en kostenraming: het verplaatst de warmte niet.
Het laat zien welke uren goedkoop zijn, welke uren de zon dekt, en wat de stroom kost
vergeleken met elk uur gewoon verwarmen.

Prijzen en PV-opbrengst moeten van buiten komen (dynamisch contract, PV-omvormer). In de
lokale test-HA zijn die sensoren er niet; deze module is daarom getest met vaste reeksen.
"""
from __future__ import annotations

import math


def _checked(series, name):
    out = []
    for i, v in enumerate(series):
        if v is None:
            out.append(None)
            continue
        f = float(v)
        if not math.isfinite(f):
            raise ValueError(f"{name}[{i}] is not a finite number")
        out.append(f)
    return out


def cheapest_hours(prices, count):
    """Indexen van de `count` goedkoopste uren (bij gelijke prijs de vroegste eerst)."""
    indexed = [(p, i) for i, p in enumerate(_checked(prices, "prices")) if p is not None]
    indexed.sort()
    return sorted(i for _, i in indexed[: max(0, int(count))])


def plan_hours(prices, demand_kwh, pv_kwh, cheap_count=6):
    """Per uur: wat de warmte kost, en of de zon of een goedkoop uur helpt.

    Geeft (uren, samenvatting). Een uur met label "zon" is volledig door PV gedekt,
    "goedkoop" is één van de `cheap_count` goedkoopste uren, anders "normaal".
    Uren zonder prijs of vraag blijven leeg (label "onbekend"), nooit geschat.
    """
    if not (len(prices) == len(demand_kwh) == len(pv_kwh)):
        raise ValueError("prices, demand and pv must have the same length")
    price_list = _checked(prices, "prices")
    demand = _checked(demand_kwh, "demand_kwh")
    pv = _checked(pv_kwh, "pv_kwh")
    if any(v is not None and v < 0 for v in pv):
        raise ValueError("pv_kwh cannot be negative")
    cheap = set(cheapest_hours(price_list, cheap_count))

    hours = []
    cost = 0.0
    baseline = 0.0
    for i, (price, need, solar) in enumerate(zip(price_list, demand, pv)):
        if price is None or need is None:
            hours.append({"hour": i, "label": "onbekend", "grid_kwh": None, "cost_eur": None})
            continue
        covered = min(need, solar or 0.0)
        grid = round(need - covered, 3)
        label = "zon" if need > 0 and grid <= 0 else ("goedkoop" if i in cheap else "normaal")
        hour_cost = round(grid * price, 4)
        cost += hour_cost
        baseline += need * price
        hours.append({"hour": i, "label": label, "grid_kwh": grid, "cost_eur": hour_cost, "pv_kwh": round(covered, 3)})

    summary = {
        "cost_eur": round(cost, 3),
        "baseline_eur": round(baseline, 3),
        "saved_by_pv_eur": round(baseline - cost, 3),
        "cheap_hours": sorted(cheap),
    }
    return hours, summary
