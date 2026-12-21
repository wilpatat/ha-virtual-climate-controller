"""Gas-opsplitsing voor tapwater vs. verwarmen (Huis-energie, zie
docs/design/cv-ketelsturing-opentherm.md's "Huis-energie"-sectie).

De gasmeter van de eigenaar voedt alleen de CV (geen los fornuis/kooktoestel),
dus het momentane gasdebiet is op te splitsen in "voor tapwater" en "voor
verwarmen" zodra bekend is hoeveel gas een liter tapwater kost. Puur een
rekenkundige afleiding - geen meting, geen sturing.
"""


def split_gas_for_hot_water(gas_rate, hot_water_flow, gas_per_liter_hot_water):
    """Split a momentary gas flow rate into tapwater and verwarmen (heating).

    gas_rate: current gas flow, m3/h.
    hot_water_flow: current hot-water flow, l/min.
    gas_per_liter_hot_water: calibration factor, m3 gas per liter tapwater
        (depends on the boiler's own efficiency and the owner's chosen tap
        temperature - not assumed here, must be supplied).

    None whenever an input is missing (sensor not configured/unavailable, or
    the calibration factor not set yet) - never a guessed number.
    """
    if gas_rate is None or hot_water_flow is None or gas_per_liter_hot_water is None:
        return None
    gas_for_hot_water = min(gas_rate, hot_water_flow * 60.0 * gas_per_liter_hot_water)
    gas_for_heating = max(0.0, gas_rate - gas_for_hot_water)
    return {"gas_for_hot_water": round(gas_for_hot_water, 4), "gas_for_heating": round(gas_for_heating, 4)}
