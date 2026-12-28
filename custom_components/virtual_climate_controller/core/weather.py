"""Wind-correctie van de buitentemperatuur (pure functies, zonder Home Assistant).

Wind koelt een huis sneller af dan de gemeten lucht alleen laat zien: meer
tochtverlies bij de kieren en meer convectie langs de gevel. Om dat in het
leren en in de prognose mee te nemen, rekenen we met een *effectieve*
buitentemperatuur die iets lager ligt als het waait:

    effectief = buiten - WIND_K * max(0, wind - WIND_FREE_MS)

Dat is een ruwe, bewuste aanname, geen gemeten fysica: WIND_K en WIND_FREE_MS
zijn ontwerpwaarden die later met echte meetdata getuned moeten worden (zie het
ontwerpdocument). Zonder windmeting verandert er niets: dan blijft de gemeten
buitentemperatuur gelden.
"""
from __future__ import annotations

# °C per m/s boven de vrije windsnelheid. Ontwerpwaarde, niet gemeten.
WIND_K = 0.15
# Tot deze windsnelheid (m/s) doet wind nog niet mee: normaal weer telt niet.
WIND_FREE_MS = 2.0
# Een windsnelheid boven dit is geen geldige meting (sensorfout) en wordt genegeerd.
WIND_MAX_MS = 60.0

_KMH_TO_MS = 1000.0 / 3600.0


def kmh_to_ms(kmh: float) -> float:
    """Windsnelheid in km/u naar m/s (Home Assistant weer rapporteert km/u)."""
    return float(kmh) * _KMH_TO_MS


# Factor naar m/s per eenheid die een weerstation kan melden.
_TO_MS = {"km/h": _KMH_TO_MS, "m/s": 1.0, "mph": 0.44704, "kn": 0.514444, "ft/s": 0.3048}


def wind_to_ms(speed, unit) -> float | None:
    """Windsnelheid in de eenheid van het weerstation naar m/s; None bij een onbekende eenheid."""
    factor = _TO_MS.get(unit or "km/h")
    return None if factor is None else float(speed) * factor


def valid_wind_ms(wind_ms) -> float | None:
    """Een bruikbare windsnelheid in m/s, of None als die ontbreekt of onzinnig is."""
    try:
        value = float(wind_ms)
    except (TypeError, ValueError):
        return None
    if value != value or value < 0 or value > WIND_MAX_MS:  # NaN, negatief of onzin
        return None
    return value


def wind_adjusted_outdoor(outdoor, wind_ms) -> float | None:
    """Effectieve buitentemperatuur met de windcorrectie.

    Geeft None als er geen buitentemperatuur is. Geeft de gemeten waarde terug
    als er geen geldige windsnelheid is (of als het niet hard genoeg waait).
    """
    if outdoor is None:
        return None
    wind = valid_wind_ms(wind_ms)
    if wind is None or wind <= WIND_FREE_MS:
        return float(outdoor)
    return float(outdoor) - WIND_K * (wind - WIND_FREE_MS)
