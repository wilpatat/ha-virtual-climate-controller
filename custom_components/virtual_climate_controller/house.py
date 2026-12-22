"""The house (fase 4d, first piece): one shared outdoor temperature for the
whole installation, instead of configuring it again on every device.

There is in practice exactly one outdoor temperature, so a per-device
outdoor_weather/outdoor_sensor (measuring.py) was a duplicated setting -
every device repeating the same answer. A device's own setting still wins
when set (see Measurement.weather/outdoor_sensor): this is only the
fallback used when a device sets neither, the same "set once, every member
can still override" shape Room already uses for its shared Learner.
"""
from __future__ import annotations

from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN

STORAGE_VERSION = 1

# Bouwplan stap 4 (2026-12-22): de ketel-entiteiten voor het paneel Ketel - alleen lezen,
# geen sturing. Elk veld is een entity_id of None, net als de huis-energiesensoren; welke
# entiteit past, bepaalt het paneel (vcc-sensors.js), hier staat alleen de keuze.
BOILER_FIELDS = (
    "flame",          # binary_sensor, brander aan
    "ch_active",      # binary_sensor, ketel verwarmt de CV
    "dhw_active",     # binary_sensor, ketel maakt tapwater
    "fault",          # binary_sensor, storing
    "modulation",     # sensor, relatieve modulatie in %
    "pressure",       # sensor, CV-waterdruk
    "burner_hours",   # sensor, branduren
)


class House:
    def __init__(self):
        self.outdoor_weather = None
        self.outdoor_sensor = None
        # Huis-energie (fase 4d vervolg, zie docs/design/cv-ketelsturing-opentherm.md's
        # "Huis-energie"-sectie): alleen meten/berekenen, geen sturing. Elk veld is een
        # entity_id of None - niet geconfigureerd betekent gewoon geen waarde, net als
        # outdoor_weather/outdoor_sensor hierboven.
        self.p1_power_sensor = None  # sensor.* in W, huidig vermogen op de hoofdaansluiting
        self.gas_sensor = None  # sensor.* gasdebiet (m3/h) of cumulatieve meterstand (m3, state_class total/total_increasing - zie _gas_rate); voedt alleen de CV
        self.hot_water_flow_sensor = None  # sensor.* in l/min, huidig warmwaterdebiet
        # 2026-12-22, op verzoek van de eigenaar (bouwplan V2): een watermeter (cumulatief,
        # L of m3) voor een exact tapwater-dagtotaal. Leeg = VCC telt later zelf op uit
        # hot_water_flow_sensor (minder nauwkeurig).
        self.water_meter_sensor = None
        self.boiler = {}  # BOILER_FIELDS -> entity_id (alleen gezette velden)
        # Bouwplan stap 4 (2026-12-22): de SAT-climate-entiteit (de huisbrede regeling),
        # alleen lezen - voor het paneel SAT op Huis en het SAT-deel van elke ruimte.
        self.sat_climate = None
        self.supply_temp_sensor = None  # sensor.* in °C, aanvoertemperatuur CV-hoofdleiding
        self.return_temp_sensor = None  # sensor.* in °C, retourtemperatuur CV-hoofdleiding
        # Kalibratiefactor voor de gasmeter-opsplitsing (m3 gas per liter tapwater), None tot
        # dit gemeten/ingesteld is - zonder deze factor levert energy_snapshot() geen
        # gas-opsplitsing (zie core/gas_split.py).
        self.gas_per_liter_hot_water = None
        # Stap 3 (terugschakelvolgorde, zie Beslissing 10): het huis-brede maximum
        # vermogen (Watt) van de hoofdaansluiting. None (de default) betekent geen
        # begrenzing - een geraden ampèragewaarde is hier riskanter dan gewoon niets
        # doen totdat de eigenaar het echte getal instelt.
        self.max_power_watts = None
        self._store = None
        # 2026-12-21, op verzoek van de eigenaar: gas_sensor kan een echte m3/h-
        # debietsensor zijn, of een cumulatieve m3-teller (zijn eigen testmeter is dat
        # laatste) - niet persistent, een korte onderbreking (HA-herstart) levert
        # gewoon weer een eerste, nog onbekende meting op, geen verzonnen rate.
        self._gas_prev_reading = None
        self._gas_prev_time = None

    async def ensure_loaded(self, hass):
        if self._store is not None:
            return
        self._store = Store(hass, STORAGE_VERSION, f"{DOMAIN}_house")
        data = await self._store.async_load()
        if data:
            self.outdoor_weather = data.get("outdoor_weather")
            self.outdoor_sensor = data.get("outdoor_sensor")
            self.p1_power_sensor = data.get("p1_power_sensor")
            self.gas_sensor = data.get("gas_sensor")
            self.hot_water_flow_sensor = data.get("hot_water_flow_sensor")
            self.water_meter_sensor = data.get("water_meter_sensor")
            self.boiler = {k: v for k, v in (data.get("boiler") or {}).items() if k in BOILER_FIELDS and v}
            self.sat_climate = data.get("sat_climate")
            self.supply_temp_sensor = data.get("supply_temp_sensor")
            self.return_temp_sensor = data.get("return_temp_sensor")
            self.gas_per_liter_hot_water = data.get("gas_per_liter_hot_water")
            self.max_power_watts = data.get("max_power_watts")

    async def save(self, hass):
        if self._store is None:
            self._store = Store(hass, STORAGE_VERSION, f"{DOMAIN}_house")
        await self._store.async_save({
            "outdoor_weather": self.outdoor_weather,
            "outdoor_sensor": self.outdoor_sensor,
            "p1_power_sensor": self.p1_power_sensor,
            "gas_sensor": self.gas_sensor,
            "hot_water_flow_sensor": self.hot_water_flow_sensor,
            "water_meter_sensor": self.water_meter_sensor,
            "boiler": dict(self.boiler),
            "sat_climate": self.sat_climate,
            "supply_temp_sensor": self.supply_temp_sensor,
            "return_temp_sensor": self.return_temp_sensor,
            "gas_per_liter_hot_water": self.gas_per_liter_hot_water,
            "max_power_watts": self.max_power_watts,
        })

    def _read(self, hass, entity_id):
        """A configured sensor's current numeric value, or None if unset/unavailable -
        same shape as Measurement's own sensor reads elsewhere in the integration."""
        if entity_id is None:
            return None
        state = hass.states.get(entity_id)
        if state is None or state.state in ("unknown", "unavailable"):
            return None
        try:
            return float(state.state)
        except (TypeError, ValueError):
            return None

    def energy_snapshot(self, hass):
        """Current P1/gas/tapwater readings plus the gas split, if calibrated - pure
        reading and calculation, no control (see core/gas_split.py). Any field whose
        sensor is not configured, or whose underlying sensor is unavailable, is None.
        """
        from .core.gas_split import split_gas_for_hot_water

        p1_power = self._read(hass, self.p1_power_sensor)
        gas_rate = self._gas_rate(hass)
        hot_water_flow = self._read(hass, self.hot_water_flow_sensor)
        supply_temp = self._read(hass, self.supply_temp_sensor)
        return_temp = self._read(hass, self.return_temp_sensor)
        return {
            "p1_power": p1_power,
            "gas_rate": gas_rate,
            "hot_water_flow": hot_water_flow,
            "supply_temp": supply_temp,
            "return_temp": return_temp,
            "gas_split": split_gas_for_hot_water(gas_rate, hot_water_flow, self.gas_per_liter_hot_water),
        }

    def _gas_rate(self, hass):
        """gas_sensor's own reading, read like any other sensor here, unless its own
        unit_of_measurement/state_class says it is a cumulative meter stand (m3,
        total/total_increasing) rather than a flow rate - then derive m3/h from two
        consecutive readings (core/gas_rate.py), 2026-12-21 on the owner's own request
        ("dit omrekenen aan de hand wat je vind in eigenschappen"): never assume the
        sensor's unit, read it from its own properties.
        """
        reading = self._read(hass, self.gas_sensor)
        if reading is None:
            return None
        state = hass.states.get(self.gas_sensor)
        state_class = state.attributes.get("state_class") if state else None
        if state_class not in ("total", "total_increasing"):
            return reading
        from .core.gas_rate import derive_gas_rate_m3_per_hour

        now = dt_util.utcnow()
        rate = derive_gas_rate_m3_per_hour(self._gas_prev_reading, self._gas_prev_time, reading, now)
        self._gas_prev_reading, self._gas_prev_time = reading, now
        return rate

    def allocate_power(self, requests):
        """Stap 3: wraps core/power_allocation.py's pure allocate_house_power()
        with this House's own configured max_power_watts (None = geen begrenzing).
        requests: iterable of (key, priority, requested_watts).
        """
        from .core.power_allocation import allocate_house_power

        return allocate_house_power(requests, self.max_power_watts)

    def allocate(self, hass, controller, demand):
        """Fase 4d: the same idea as Room.allocate() (fase 4c), one level up -
        across rooms (and standalone devices) sharing one house-wide
        resource (the boiler). A room or standalone device with a lower
        house_priority number is tried first; what it is already delivering
        (output_percent) reduces what a higher-numbered room or device is
        still asked to add, never below 0. Equal priority (the default, 0
        for everyone) is a no-op, same as Room.allocate().
        """
        if demand is None:
            return demand
        own_room = getattr(controller, "room", None)
        own_priority = own_room.house_priority if own_room is not None else controller.values.get("house_priority", 0)

        covered = 0.0
        for room in hass.data.get(f"{DOMAIN}_rooms", {}).values():
            if room is own_room:
                continue
            if room.house_priority < own_priority:
                covered += room.output_percent or 0
        for other in hass.data.get(DOMAIN, {}).values():
            if not hasattr(other, "source") or other is controller or getattr(other, "room", None) is not None:
                continue  # not a real controller, is this one, or already counted through its room above
            if other.values.get("house_priority", 0) < own_priority:
                covered += other.output_percent or 0
        return max(0.0, demand - covered)


async def async_get_house(hass):
    """The one shared House for this hass instance, created and loaded on first use."""
    house = hass.data.get(f"{DOMAIN}_house")
    if house is None:
        house = hass.data[f"{DOMAIN}_house"] = House()
    await house.ensure_loaded(hass)
    return house
