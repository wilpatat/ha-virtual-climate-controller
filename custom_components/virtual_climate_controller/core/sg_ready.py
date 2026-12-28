"""SG Ready: welke stand kiest een warmtepomp of boiler voor het huis (pure functie).

SG Ready kent vier standen die het apparaat via zijn contacten krijgt:
  1 = geblokkeerd (duur of het net is overbelast; niet bijstoken)
  2 = normaal bedrijf
  3 = aanbevolen (goedkope stroom, of PV-overschot: meer warmte opslaan)
  4 = verplicht/boost (negatieve prijs, of veel PV-overschot)

De vertaling naar de relais van het specifieke apparaat hoort bij het apparaat zelf en
is hier niet uitgewerkt. Drempels zijn ontwerpwaarden; ze moeten met de eigen prijs en
PV-opbrengst gekozen worden.
"""
from __future__ import annotations

import math

BLOCKED, NORMAL, RECOMMENDED, FORCED = 1, 2, 3, 4

PRICE_LOW_EUR = 0.10     # €/kWh: onder dit is stroom goedkoop -> aanbevolen
PRICE_HIGH_EUR = 0.35    # €/kWh: boven dit is stroom duur -> geblokkeerd
PV_SURPLUS_KW = 1.0      # PV-overschot vanaf dit vermogen -> aanbevolen
PV_BOOST_KW = 3.0        # zoveel overschot -> verplicht (boost)


def sg_ready_mode(price_eur_kwh, pv_surplus_kw=0.0, grid_limited=False,
                  price_low=PRICE_LOW_EUR, price_high=PRICE_HIGH_EUR,
                  pv_surplus=PV_SURPLUS_KW, pv_boost=PV_BOOST_KW):
    """Kies de SG Ready-stand en geef de reden erbij.

    Volgorde van belang: het net gaat voor, dan negatieve prijs/veel zon, dan goedkoop,
    dan duur. Zonder prijs (None) valt het terug op normaal bedrijf, nooit op een geschatte prijs.
    """
    surplus = 0.0 if pv_surplus_kw is None or not math.isfinite(float(pv_surplus_kw)) else float(pv_surplus_kw)
    if grid_limited:
        return BLOCKED, "net overbelast"
    if price_eur_kwh is None or not math.isfinite(float(price_eur_kwh)):
        return NORMAL, "geen prijs bekend"
    price = float(price_eur_kwh)
    if price < 0:
        return FORCED, "negatieve stroomprijs"
    if surplus >= pv_boost:
        return FORCED, "veel PV-overschot"
    if price <= price_low:
        return RECOMMENDED, "goedkope stroom"
    if surplus >= pv_surplus:
        return RECOMMENDED, "PV-overschot"
    if price >= price_high:
        return BLOCKED, "dure stroom"
    return NORMAL, "normaal tarief"
