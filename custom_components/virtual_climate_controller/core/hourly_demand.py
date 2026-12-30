"""Verwacht warmteverbruik per uur (pure functies, zonder Home Assistant).

Het model van het leren is: vermogen (procent van het maximum) = q * (doel - buiten),
met q in procent per graad (zie core/learn.py). Hiermee rekenen we per uur uit hoeveel
energie een ruimte of het huis nodig heeft, op basis van een buitenverwachting per uur.

Dit is een verwachting, geen meting. Het gebruikt het gemiddelde leermodel en een
vaste maximale vermogen-aanname; per huis moet q nog met meetdata gecontroleerd worden.
"""
from __future__ import annotations

import math


def _percent(q_percent_per_c: float, target: float, outdoor: float, base_percent: float) -> float:
    """Vermogen in procent, begrensd op 0..100."""
    return min(100.0, max(0.0, base_percent + q_percent_per_c * (target - outdoor)))


def hourly_demand_kwh(q_percent_per_c, target, outdoor_by_hour, max_kw, base_percent=0.0):
    """Verwachte energie per uur in kWh (één getal per uur van de buitenverwachting).

    Een uur zonder buitenwaarde (None of geen eindig getal) geeft None, zodat de
    aanroeper het ziet in plaats van een verzonnen waarde.
    """
    if max_kw < 0:
        raise ValueError("max_kw must be zero or more")
    out = []
    for outdoor in outdoor_by_hour:
        if outdoor is None or not math.isfinite(float(outdoor)):
            out.append(None)
            continue
        pct = _percent(float(q_percent_per_c), float(target), float(outdoor), float(base_percent))
        out.append(round(pct / 100.0 * float(max_kw), 3))  # 1 uur: kW komt gelijk uit op kWh
    return out


def total_kwh(hourly):
    """Som van de uren met een waarde; uren zonder waarde tellen niet mee."""
    return round(sum(v for v in hourly if v is not None), 3)
