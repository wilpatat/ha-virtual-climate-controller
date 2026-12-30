"""The house (fase 4d, first piece): one shared outdoor temperature for the
whole installation, instead of configuring it again on every device.

There is in practice exactly one outdoor temperature, so a per-device
outdoor_weather/outdoor_sensor (measuring.py) was a duplicated setting -
every device repeating the same answer. Since bouwplan V20 (2026-12-23) the
house's source is the only one: a device's own source is gone, and
adopt_device_outdoor moves an old one over once.
"""
from __future__ import annotations

import asyncio
from datetime import timedelta

from homeassistant.core import CoreState, callback
from homeassistant.helpers.event import async_track_state_change_event, async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import BACKEND_CV_ZONE, BACKEND_SETPOINT, DOMAIN
from .core.hot_water import DailyHotWater, liters, liters_per_minute
from .core.gas_shares import GasShares
from .core.gas_totals import GasTotals
from .core.house_load import HeldDraw, OtherLoad, watts_from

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
    "gas_ch",         # sensor, gas dat de ketel voor de CV verbruikt (m3/h); met gas_dhw vergeleken met de gasmeter
    "gas_dhw",        # sensor, gas dat de ketel voor tapwater verbruikt (m3/h)
)

# V35 (bouwplan, 2026-12-23): de gasmeter en de ketel moeten gelijk lopen. Een blijvend verschil
# groter dan dit (m3/h), langer dan GAS_MISMATCH_MINUTES, is een waarschuwing - tenzij de eigenaar
# heeft aangegeven dat de gasmeter ook andere toestellen voedt.
GAS_MISMATCH_M3H = 0.05
GAS_MISMATCH_MINUTES = 30
GAS_STUCK_AFTER = timedelta(minutes=90)  # longer than an hourly meter needs to report
GAS_STUCK_M3 = 0.3                       # and the boiler used clearly more than a meter's step
GAS_COMPARE_HOURS = 2                    # a meter's delay averages out over this much time
METER_AWAY = timedelta(minutes=15)       # a water meter away this long hands over to the flow sensor


# A change in the other load smaller than this is meter noise, not a reason to decide again.
POWER_CHECK_STEP_W = 50.0


POWER_KINDS = ("stage", "electric_setpoint")  # apparaten die hun Watt in de huisgrens tellen


class House:
    def __init__(self):
        self._load_lock = asyncio.Lock()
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
        # Tapwater vandaag (bouwplan V2): de dagteller, bewaard over herstarts. Telt met de
        # watermeter als die gekoppeld is, anders uit hot_water_flow_sensor.
        self.hot_water = DailyHotWater()
        self._hw_unsubs = []
        self._hw_watched = []
        self._hw_listeners = []
        self._house_listeners = []  # panel/house/subscribe (stap 3)
        self._house_unsub = None
        self.supply_temp_sensor = None  # sensor.* in °C, aanvoertemperatuur CV-hoofdleiding
        self.return_temp_sensor = None  # sensor.* in °C, retourtemperatuur CV-hoofdleiding
        # Kalibratiefactor voor de gasmeter-opsplitsing (m3 gas per liter tapwater), None tot
        # dit gemeten/ingesteld is - zonder deze factor levert energy_snapshot() geen
        # gas-opsplitsing (zie core/gas_split.py).
        self.gas_per_liter_hot_water = None
        self.gas_kwh_per_m3 = None  # None: the default (core/energy.py)
        self.gas_totals = GasTotals()  # m3 for heating and hot water, kept over restarts
        self._gas_total_mark = None    # meter stand (m3) already divided over the two
        self._gas_total_time = None
        self.gas_shares = GasShares()  # today's heating gas per CV device, estimated
        # Stap 3 (terugschakelvolgorde, zie Beslissing 10): het huis-brede maximum
        # vermogen (Watt) van de hoofdaansluiting. None (de default) betekent geen
        # begrenzing - een geraden ampèragewaarde is hier riskanter dan gewoon niets
        # doen totdat de eigenaar het echte getal instelt.
        self.max_power_watts = None
        # Vrij te houden onder dat maximum, voor pieken (waterkoker, wasmachine). None = 0.
        self.reserve_watts = None
        # De fasen (1, 2, 3) waarvan de gebruiker het balkje uitzette, in de gezondheidscheck.
        self.hidden_phases = []
        # V35: de gasmeter voedt ook andere toestellen (fornuis): dan geen verschil-waarschuwing.
        self.gas_other_appliances = False
        # Radiatoren zonder kraan per HA-ruimte (area_id -> namen): één plek, ook voor ruimtes zonder VCC-apparaat.
        self.radiators_no_valve = {}
        # Kamersensor per HA-ruimte zonder VCC-apparaat (area_id -> sensor): alleen tonen, niet regelen.
        self.radiator_sensors = {}
        self._gas_rate_now = None
        self._gas_diff_now = None
        self._gas_mismatch_since = None
        # Gasmax van de ketel in m3 per uur, van het typeplaatje (een gewone cv-ketel ligt rond 2,5 tot 3,0).
        # None tot de eigenaar het invult: de naald van de gasmeter blijft dan leeg.
        self.gas_max_m3h = None
        # Bouwplan stap 6b (2026-12-23): with a P1 meter the power limit also counts the rest
        # of the house (an oven, a charging car), not only VCC's own heaters. See
        # core/house_load.py; a stale or missing P1 reading falls back to the heaters alone.
        self.other_load = OtherLoad()
        self.held_draw = HeldDraw()
        self._p1_unsubs = []
        self._p1_tracked = None
        self._p1_acted_on = None
        self._store = None
        # 2026-12-21, op verzoek van de eigenaar: gas_sensor kan een echte m3/h-
        # debietsensor zijn, of een cumulatieve m3-teller (zijn eigen testmeter is dat
        # laatste) - niet persistent, een korte onderbreking (HA-herstart) levert
        # gewoon weer een eerste, nog onbekende meting op, geen verzonnen rate.
        self._gas_prev_reading = None
        self._gas_prev_time = None
        self._gas_held = None
        self._boiler_m3 = None         # m3 the boiler used since the meter's last change
        self._boiler_time = None       # when that was last added up
        self._burning_since = None     # first time the boiler burned since that change
        self._mark_is_change = False   # the mark is a real change, not the first reading
        self._gas_compared = None      # meter minus boiler over the last intervals, m3/h
        self._gas_intervals = []       # (hours, meter m3, boiler m3) between meter changes
        self._boiler_gap = False       # a boiler sensor was away since the last change
        self._meter_gone = None        # since when the water meter gives nothing
        self._meters = None            # which gas and water meter the counting is for

    async def ensure_loaded(self, hass):
        # Every device sets up at the same time after a restart. Without the lock a second
        # device got the house while the first was still loading it: empty, and the
        # outdoor-source move (adopt_device_outdoor) then saved that empty house over the
        # stored one - P1 sensor, power limit, boiler and SAT gone after the update to b3.
        async with self._load_lock:
            if self._store is not None:
                return
            store = Store(hass, STORAGE_VERSION, f"{DOMAIN}_house")
            data = await store.async_load()
            self._store = store
            if data:
                self.outdoor_weather = data.get("outdoor_weather")
                self.outdoor_sensor = data.get("outdoor_sensor")
                self.p1_power_sensor = data.get("p1_power_sensor")
                self.gas_sensor = data.get("gas_sensor")
                self.hot_water_flow_sensor = data.get("hot_water_flow_sensor")
                self.water_meter_sensor = data.get("water_meter_sensor")
                self.boiler = {k: v for k, v in (data.get("boiler") or {}).items() if k in BOILER_FIELDS and v}
                self.sat_climate = data.get("sat_climate")
                self.hot_water = DailyHotWater.from_dict(data.get("hot_water"))
                self.supply_temp_sensor = data.get("supply_temp_sensor")
                self.return_temp_sensor = data.get("return_temp_sensor")
                self.gas_per_liter_hot_water = data.get("gas_per_liter_hot_water")
                self.gas_kwh_per_m3 = data.get("gas_kwh_per_m3")
                self.gas_totals = GasTotals(data.get("gas_totals"))
                self.gas_shares = GasShares(data.get("gas_shares"))
                self.max_power_watts = data.get("max_power_watts")
                self.reserve_watts = data.get("reserve_watts")
                self.hidden_phases = [n for n in data.get("hidden_phases") or [] if n in (1, 2, 3)]
                self.gas_max_m3h = data.get("gas_max_m3h")
                self.gas_other_appliances = bool(data.get("gas_other_appliances", False))
                self.radiators_no_valve = {k: list(v) for k, v in (data.get("radiators_no_valve") or {}).items() if isinstance(v, list)}
                self.radiator_sensors = {k: v for k, v in (data.get("radiator_sensors") or {}).items() if isinstance(v, str) and v}

    async def save(self, hass):
        if self._store is None:
            self._store = Store(hass, STORAGE_VERSION, f"{DOMAIN}_house")
        await self._store.async_save(self._data())

    def _data(self):
        return {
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
            "gas_kwh_per_m3": self.gas_kwh_per_m3,
            "max_power_watts": self.max_power_watts,
            "reserve_watts": self.reserve_watts,
            "hidden_phases": list(self.hidden_phases),
            "gas_max_m3h": self.gas_max_m3h,
            "gas_other_appliances": self.gas_other_appliances,
            "radiators_no_valve": {k: list(v) for k, v in self.radiators_no_valve.items()},
            "radiator_sensors": dict(self.radiator_sensors),
            "hot_water": self.hot_water.to_dict(),
            "gas_totals": self.gas_totals.to_dict(),
            "gas_shares": self.gas_shares.to_dict(),
        }

    # --- Tapwater vandaag ------------------------------------------------
    def start_hot_water_tracking(self, hass):
        """Count today's hot water: every minute, and on every change of the coupled flow
        sensor or water meter (a short tap would otherwise fall between two minutes).
        Idempotent; the sensors are read again on each start, so a changed coupling (which
        reloads every entry, see panel_settings.ws_set_house) is picked up."""
        watched = [e for e in (self.water_meter_sensor, self.hot_water_flow_sensor) if e]
        if self._hw_unsubs:
            if watched == self._hw_watched:
                return
            for unsub in self._hw_unsubs:
                unsub()
            self._hw_unsubs = []
        self._hw_watched = watched
        self._new_meters()
        # Named @callback functions, not lambdas: Home Assistant runs a plain lambda in a
        # worker thread, and the counter must run in the event loop.
        @callback
        def _on_interval(now):
            self.hot_water_tick(hass)
            self.gas_check(hass, dt_util.utcnow())
            self.gas_total_tick(hass, dt_util.utcnow())
            self.notify_house()

        @callback
        def _on_change(event):
            self.hot_water_tick(hass)

        self._hw_unsubs.append(async_track_time_interval(hass, _on_interval, timedelta(minutes=1), cancel_on_shutdown=True))
        if watched:
            self._hw_unsubs.append(async_track_state_change_event(hass, watched, _on_change))
        self.hot_water_tick(hass)

    def stop_hot_water_tracking(self, hass):
        for unsub in self._hw_unsubs:
            unsub()
        self._hw_unsubs = []
        if self._store is not None:
            hass.async_create_task(self._store.async_save(self._data()))

    # --- Abonnement van het huisoverzicht (stap 3: push i.p.v. polling) ---------
    def add_house_listener(self, hass, listener):
        """Called on every change of the house's readings or settings (panel/house/subscribe).
        The sensors are watched only while somebody listens."""
        self._house_listeners.append(listener)
        if self._house_unsub is None:
            self._house_unsub = self._watch_house(hass)

        def _unsub():
            if listener in self._house_listeners:
                self._house_listeners.remove(listener)
            if not self._house_listeners and self._house_unsub is not None:
                self._house_unsub()
                self._house_unsub = None
        return _unsub

    def _new_meters(self):
        """Another gas or water meter has its own stand: start from there, not from the old one."""
        meters = (self.gas_sensor, self.water_meter_sensor)
        if self._meters is not None and meters != self._meters:
            if meters[0] != self._meters[0]:
                self._gas_prev_reading = self._gas_prev_time = self._gas_held = self._gas_rate_now = None
                self._boiler_m3 = self._burning_since = self._gas_compared = None
                self._gas_intervals.clear()
                self._mark_is_change = False
                self._gas_total_mark = self._gas_total_time = None
                self.gas_totals.reset()
            if meters[1] != self._meters[1]:
                self.hot_water.meter_base = None  # today's litres stay, the new meter continues them
        self._meters = meters

    def rewatch_house(self, hass):
        """The coupled sensors may have changed (set_house): watch the current ones."""
        self._new_meters()
        if self._house_unsub is not None:
            self._house_unsub()
        self._house_unsub = self._watch_house(hass) if self._house_listeners else None
        # De P1-volging (other load, heaters' limit check) volgt ook de nieuwe meter. start_power_tracking
        # is idempotent: zelfde meter = niets, andere meter = opnieuw abonneren.
        self.start_power_tracking(hass)

    def _watch_house(self, hass):
        watched = [e for e in (self.p1_power_sensor, self.gas_sensor, self.hot_water_flow_sensor,
                               self.water_meter_sensor, self.supply_temp_sensor, self.return_temp_sensor) if e]
        if not watched:
            return None

        @callback
        def _on_change(event):
            self.notify_house()
        return async_track_state_change_event(hass, watched, _on_change)

    @callback
    def notify_house(self):
        for listener in list(self._house_listeners):
            listener()

    def add_hot_water_listener(self, listener):
        self._hw_listeners.append(listener)
        return lambda: self._hw_listeners.remove(listener) if listener in self._hw_listeners else None

    @callback
    def hot_water_tick(self, hass, now=None):
        self._new_meters()
        def reading(entity_id, convert):
            state = hass.states.get(entity_id) if entity_id else None
            value = self._read(hass, entity_id)
            return convert(value, state.attributes.get("unit_of_measurement")) if state is not None else None
        meter = reading(self.water_meter_sensor, liters)
        now = now or dt_util.now()
        if meter is None and self.water_meter_sensor:
            self._meter_gone = self._meter_gone or now
        else:
            self._meter_gone = None
        use_flow = meter is None and (self._meter_gone is None or now - self._meter_gone >= METER_AWAY)
        flow = reading(self.hot_water_flow_sensor, liters_per_minute) if use_flow else None
        if meter is None and flow is None and self.hot_water.source is None:
            return  # nothing coupled (yet): no counter, no "0 liters" pretending to be a reading
        self.hot_water.tick(now, flow_l_min=flow, meter_l=meter)
        if self._store is not None:
            self._store.async_delay_save(self._data, 60)
        for listener in list(self._hw_listeners):
            listener()
        self.notify_house()

    def hot_water_today(self):
        """Today's liters for the panel, or None when nothing was ever counted."""
        if self.hot_water.source is None:
            return None
        if self.hot_water.day != dt_util.now().date().isoformat():
            return {"day": dt_util.now().date().isoformat(), "liters": 0.0, "complete": False, "source": self.hot_water.source}
        return self.hot_water.snapshot()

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

    def _phase_states(self, hass):
        """The meter's own three phase sensors beside the P1 sensor, or None (also for a
        one-phase connection, which has at most L1)."""
        if not self.p1_power_sensor:
            return None
        for pattern in ("{}_phase_{}", "{}_phase_l{}", "{}_l{}", "{}_fase_{}", "{}_fase_l{}"):
            states = [hass.states.get(pattern.format(self.p1_power_sensor, n)) for n in (1, 2, 3)]
            if all(states):
                return states
        return None

    def silent_phases(self, hass):
        """The shown phases (1, 2, 3) without a value for a day or longer."""
        day_ago = dt_util.utcnow() - timedelta(days=1)
        return [
            n for n, s in enumerate(self._phase_states(hass) or [], start=1)
            if n not in self.hidden_phases and s.state in ("unknown", "unavailable") and s.last_changed < day_ago
        ]

    def phase_quiet_hours(self, hass):
        """Per phase how many hours it has been without a value, None while it gives one."""
        now = dt_util.utcnow()
        return [
            round((now - s.last_changed).total_seconds() / 3600, 1) if s.state in ("unknown", "unavailable") else None
            for s in self._phase_states(hass) or []
        ]

    def _p1_phases(self, hass):
        """Power per phase (L1, L2, L3) in W; None without three phase sensors. Only shown
        (the panel leaves out the phases the user hid), the power limit uses the total."""
        states = self._phase_states(hass)
        if states is None:
            return None
        return [watts_from(self._read(hass, s.entity_id), s.attributes.get("unit_of_measurement")) for s in states]

    def energy_snapshot(self, hass):
        """Current P1/gas/tapwater readings plus the gas split, if calibrated - pure
        reading and calculation, no control (see core/gas_split.py). Any field whose
        sensor is not configured, or whose underlying sensor is unavailable, is None.
        """
        from .core.gas_split import split_gas_for_hot_water

        p1_power = self.p1_watts(hass)
        # Een cumulatieve gasmeter krijgt zijn debiet van de minuut-tick (gas_check). Hier niet
        # opnieuw afleiden: _gas_rate schrijft het vorige meetpunt weg, en elke paneel-update zou dat
        # dan steeds verversen, waardoor de tick nooit meer een interval van minstens 30 s ziet (de
        # gaskaart bleef "–"). Een sensor die al een debiet geeft, wordt gewoon direct gelezen.
        gas_rate = self._gas_rate_now if self._cumulative_gas(hass) else self._read(hass, self.gas_sensor)
        flow_state = hass.states.get(self.hot_water_flow_sensor) if self.hot_water_flow_sensor else None
        hot_water_flow = None if flow_state is None else liters_per_minute(
            self._read(hass, self.hot_water_flow_sensor), flow_state.attributes.get("unit_of_measurement"))
        supply_temp = self._read(hass, self.supply_temp_sensor)
        return_temp = self._read(hass, self.return_temp_sensor)
        return {
            "p1_power": p1_power,
            "gas_rate": gas_rate,
            "hot_water_flow": hot_water_flow,
            "supply_temp": supply_temp,
            "return_temp": return_temp,
            "gas_split": split_gas_for_hot_water(gas_rate, hot_water_flow, self.gas_per_liter_hot_water),
            "hot_water_today": self.hot_water_today(),
            # Stap 6b: what the rest of the house uses (P1 minus the heaters, held after a
            # peak), as the power limit plans with it; None without a house maximum or a
            # fresh P1 reading.
            "other_load": self.other_load_watts(hass),
            "other_load_release": (self.other_load.release(dt_util.utcnow().timestamp())
                                   if self.other_load_watts(hass) is not None else []),
            "p1_phases": self._p1_phases(hass),
            "gas_leak_warning": self._gas_warning(),
            "gas_diff": self._gas_diff_now,
        }

    def gas_split_ready(self):
        """Everything the split needs: a gas meter, the gas per liter and a hot water count."""
        return bool(self.gas_sensor and self.gas_per_liter_hot_water and self.hot_water.source)

    def gas_total_tick(self, hass, now):
        """Divide the gas since the last tick: over hot water and heating when that split is set
        up (core/gas_totals.py), and the heating part over the CV devices (core/gas_shares.py).
        A meter stand counts by its difference, a flow sensor (m3/h) over the time between two
        ticks. Gas used while Home Assistant was down is not counted: its hot water is unknown."""
        state = hass.states.get(self.gas_sensor) if self.gas_sensor else None
        split = self.gas_split_ready()
        if not split:
            self.gas_totals.reset()
        if state is None:
            self._gas_total_mark = self._gas_total_time = None
            return
        last, self._gas_total_time = self._gas_total_time, now
        if split:
            counted = self.hot_water.snapshot()
            self.gas_totals.add_liters(counted["day"], counted["liters"], self.gas_per_liter_hot_water, now.timestamp())
        self.gas_shares.weigh(self._gas_weights(hass))
        reading = self._read(hass, self.gas_sensor)
        if reading is None:
            return  # the next stand has this gas too
        unit = (state.attributes.get("unit_of_measurement") or "").replace("\u00b3", "3").lower()
        m3 = 0.0
        if self._cumulative_gas(hass):
            if unit != "m3":
                return
            mark, self._gas_total_mark = self._gas_total_mark, reading
            if mark is not None and reading >= mark:
                m3 = reading - mark
        elif unit == "m3/h" and last is not None:
            m3 = reading * min((now - last).total_seconds(), 120) / 3600
        heating = m3  # without the split all of it: the hot water then counts as heating
        if split:
            before = self.gas_totals.heating
            self.gas_totals.add_gas(m3, now.timestamp())
            heating = self.gas_totals.heating - before
        from .panel_data import room_area
        rooms = {c.source: room_area(hass, c) for c in self._cv_controllers(hass)}
        self.gas_shares.add_gas(dt_util.as_local(now).date().isoformat(), heating, rooms)
        # Written at once: the delayed save of the hot water count moves on every minute.
        if m3 > 0 and self._store is not None:
            hass.async_create_task(self._store.async_save(self._data()))
        for listener in list(self._hw_listeners):
            listener()

    def _cv_controllers(self, hass):
        return [c for c in hass.data.get(DOMAIN, {}).values()
                if getattr(c, "backend_kind", None) in (BACKEND_SETPOINT, BACKEND_CV_ZONE)
                and getattr(c, "started", False)]

    def _gas_weights(self, hass):
        """The CV devices that ask for heat now, each by how much it asks."""
        return {c.source: max(c.demand_percent or 100, 10) for c in self._cv_controllers(hass) if c.heating_now}

    def gas_share(self, hass, source):
        """(estimated m3 today, estimated m3/h now) of one CV device, or (None, None) without a
        gas meter; the rate is None while the meter has not shown one."""
        if not self.gas_sensor or hass.states.get(self.gas_sensor) is None:
            return None, None
        used = self.gas_shares.used(source, dt_util.now().date().isoformat())
        total = self._heating_rate(hass)
        return round(used, 3), None if total is None else round(self.gas_shares.rate(source, total), 3)

    def _heating_rate(self, hass):
        """m3/h going to heating now; all gas without the split. Cheap: asked for every CV device."""
        from .core.gas_split import split_gas_for_hot_water

        rate = self._gas_rate_now if self._cumulative_gas(hass) else self._read(hass, self.gas_sensor)
        state = hass.states.get(self.hot_water_flow_sensor) if self.hot_water_flow_sensor else None
        flow = None if state is None else liters_per_minute(
            self._read(hass, self.hot_water_flow_sensor), state.attributes.get("unit_of_measurement"))
        split = split_gas_for_hot_water(rate, flow, self.gas_per_liter_hot_water)
        return split["gas_for_heating"] if split else rate

    def gas_check(self, hass, now):
        """V35: gasmeter against the boiler, once a minute. The difference must stay above
        GAS_MISMATCH_M3H for GAS_MISMATCH_MINUTES before it is a warning. Only when both the
        boiler CH and tap-water gas sensors are coupled and the meter reads a rate."""
        self._new_meters()
        previous = self._gas_prev_time
        rate = self._gas_rate(hass)
        self._gas_rate_now = rate
        ch = self._read(hass, self.boiler.get("gas_ch"))
        dhw = self._read(hass, self.boiler.get("gas_dhw"))
        boiler = None if ch is None or dhw is None else ch + dhw
        diff = self._meter_against_boiler(hass, now, boiler, self._gas_prev_time != previous)
        if diff is None:
            self._gas_diff_now = None
            self._gas_mismatch_since = None
            return
        self._gas_diff_now = round(diff, 3)
        if abs(diff) > GAS_MISMATCH_M3H and not self.gas_other_appliances:
            if self._gas_mismatch_since is None:
                self._gas_mismatch_since = now
        else:
            self._gas_mismatch_since = None

    def _meter_against_boiler(self, hass, now, boiler, moved):
        """Meter minus boiler in m3/h over the same time, or None when unknown. A flow sensor is
        compared with what the boiler uses now. A meter stand is compared by amounts: what it
        counted between its last two changes against what the boiler used in that time, and while
        it stands still only once the boiler has burned longer than an hourly meter needs."""
        last, self._boiler_time = self._boiler_time, now
        if not self._cumulative_gas(hass):
            return None if boiler is None or self._gas_rate_now is None else self._gas_rate_now - boiler
        if boiler is None:
            self._boiler_gap = True  # this interval cannot be compared; the stuck check goes on
        elif self._boiler_m3 is not None:
            self._boiler_m3 += boiler * (min((now - last).total_seconds(), 120) / 3600 if last else 0)
        if boiler and self._burning_since is None:
            self._burning_since = now
        if moved:
            if self._gas_held is not None and self._mark_is_change and not self._boiler_gap:
                rate, seconds = self._gas_held
                self._gas_intervals.append((seconds / 3600, rate * seconds / 3600, self._boiler_m3))
            self._gas_compared = self._meter_minus_boiler()
            self._mark_is_change = self._gas_held is not None
            self._boiler_m3 = 0.0
            self._boiler_gap = False
            self._burning_since = None
        if boiler is None:
            return None
        if (self._burning_since is not None and now - self._burning_since > GAS_STUCK_AFTER
                and (self._boiler_m3 or 0) > GAS_STUCK_M3):
            return -self._boiler_m3 / ((now - self._gas_prev_time).total_seconds() / 3600)
        if self._gas_held is not None and self._gas_held[0] and self._gas_rate_now == self._gas_held[0]:
            return self._gas_compared
        return None

    def _meter_minus_boiler(self):
        """Meter minus boiler in m3/h over the last intervals together (at least an hour), so a
        meter that reports late or a boiler that cycles is not read as a difference."""
        kept = self._gas_intervals
        while len(kept) > 1 and sum(x[0] for x in kept[1:]) >= GAS_COMPARE_HOURS:
            kept.pop(0)
        hours = sum(x[0] for x in kept)
        if hours < 0.99:
            return None
        return (sum(x[1] for x in kept) - sum(x[2] for x in kept)) / hours

    def _gas_warning(self):
        """The warning dict once the difference has lasted long enough, else None."""
        since = self._gas_mismatch_since
        if since is None or dt_util.utcnow() - since < timedelta(minutes=GAS_MISMATCH_MINUTES):
            return None
        return {"since": since.isoformat(), "diff": self._gas_diff_now}

    def _cumulative_gas(self, hass):
        """True when the gas sensor reports a cumulative meter stand (state_class total or
        total_increasing), so its flow rate has to be derived from two readings."""
        state = hass.states.get(self.gas_sensor) if self.gas_sensor else None
        if state is None:
            return False
        unit = (state.attributes.get("unit_of_measurement") or "").replace("³", "3").lower()
        return state.attributes.get("state_class") in ("total", "total_increasing") or unit == "m3"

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
        if not self._cumulative_gas(hass):
            return reading
        if reading <= 0 and self._gas_prev_reading:  # a meter that reports 0 for a moment
            return self._gas_held[0] if self._gas_held else None
        from .core.gas_rate import derive_gas_rate_m3_per_hour, rate_without_change

        now = dt_util.utcnow()
        previous, since = self._gas_prev_reading, self._gas_prev_time
        if previous is None or since is None or reading < previous:  # first reading, or a new meter
            self._gas_prev_reading, self._gas_prev_time, self._gas_held = reading, now, None
            return None
        elapsed = (now - since).total_seconds()
        if reading == previous:
            return rate_without_change(self._gas_held, elapsed)
        rate = derive_gas_rate_m3_per_hour(previous, since, reading, now)
        if rate is None:  # too soon after the last change: keep the window open
            return self._gas_held[0] if self._gas_held else None
        self._gas_prev_reading, self._gas_prev_time, self._gas_held = reading, now, (rate, elapsed)
        return rate

    # --- Power limit with the P1 meter (bouwplan stap 6b) -----------------
    @staticmethod
    def claimed_percent(device):
        """What a stage device uses or has been told to use (0-100): the higher of its
        reported stage and the stage it was just commanded, so a High that was sent but not
        yet confirmed is already counted (controller.py's power limit uses the same)."""
        reported = getattr(device, "output_percent", 0) or 0
        powers = getattr(device, "powers", None)
        commanded = powers.get(getattr(device, "commanded", None), 0) if isinstance(powers, dict) else 0
        return max(reported, commanded or 0)

    def heaters_watts(self, hass, now=None):
        """What VCC's electric heaters use as the P1 meter sees it, by their configured
        power on High; with `now`, a heater that just stepped down still counts its old
        draw until the meter caught up (core/house_load.py's HeldDraw)."""
        total = 0.0
        for key, device in hass.data.get(DOMAIN, {}).items():
            if getattr(device, "backend_kind", None) not in POWER_KINDS:
                continue
            high = (getattr(device, "values", None) or {}).get("power_high_watts") or None
            if high:
                watts = self.claimed_percent(device) / 100.0 * high
                total += watts if now is None else self.held_draw.value(key, now, watts)
        return total

    def p1_watts(self, hass):
        """The P1 meter's current power in W (converted from kW if that is its unit)."""
        state = hass.states.get(self.p1_power_sensor) if self.p1_power_sensor else None
        if state is None:
            return None
        return watts_from(self._read(hass, self.p1_power_sensor), state.attributes.get("unit_of_measurement"))

    def sample_p1(self, hass):
        """Take the P1 meter's current reading into the other load, at the time HA last
        heard from the meter (so a meter that stopped reporting goes stale)."""
        if hass.state is not CoreState.running:
            # While Home Assistant starts, heaters that are not loaded yet would count as the
            # rest of the house, and that false peak would hold the others down for minutes.
            return
        watts = self.p1_watts(hass)
        if watts is None:
            return
        state = hass.states.get(self.p1_power_sensor)
        when = (getattr(state, "last_reported", None) or state.last_updated).timestamp()
        self.other_load.add(when, watts, self.heaters_watts(hass, dt_util.utcnow().timestamp()))

    def other_load_watts(self, hass):
        """What the rest of the house uses, to keep free under the house maximum; None
        without a house maximum, without a P1 meter, or with a stale reading."""
        if self.max_power_watts is None or not self.p1_power_sensor:
            return None
        return self.other_load.value(dt_util.utcnow().timestamp())

    def start_power_tracking(self, hass):
        """Follow the P1 meter: on every reading (and every 30 s) update the other load, and
        when it changed enough, let the electric heaters check the limit at once - a rise
        steps them down straight away, a fall (after the hold) lets them step up again.
        Idempotent; a changed P1 sensor is picked up."""
        if self._p1_unsubs and self._p1_tracked == self.p1_power_sensor:
            return
        self.stop_power_tracking()
        if not self.p1_power_sensor:
            return
        self._p1_tracked = self.p1_power_sensor

        @callback
        def _on_change(event):
            self.power_check(hass)

        @callback
        def _on_interval(now):
            self.power_check(hass)

        self._p1_unsubs.append(async_track_state_change_event(hass, [self.p1_power_sensor], _on_change))
        self._p1_unsubs.append(async_track_time_interval(hass, _on_interval, timedelta(seconds=30), cancel_on_shutdown=True))
        self.power_check(hass)

    def stop_power_tracking(self):
        for unsub in self._p1_unsubs:
            unsub()
        self._p1_unsubs = []
        self._p1_tracked = None
        self.other_load.clear()
        self.held_draw.clear()
        self._p1_acted_on = None

    @property
    def limit_watts(self):
        """What VCC keeps the house under: the house maximum (the connection) minus the
        reserve the user keeps free. None without a house maximum."""
        if self.max_power_watts is None:
            return None
        return max(0.0, self.max_power_watts - (self.reserve_watts or 0.0))

    @callback
    def power_check(self, hass):
        self.sample_p1(hass)
        if self.max_power_watts is None:
            return
        value = self.other_load_watts(hass)
        old = self._p1_acted_on
        if old is not None and value is not None and abs(value - old) < POWER_CHECK_STEP_W:
            return  # meter noise: not worth a new decision
        if value == old:
            return
        self._p1_acted_on = value
        for device in list(hass.data.get(DOMAIN, {}).values()):
            if getattr(device, "backend_kind", None) not in POWER_KINDS or not getattr(device, "_startup_ready", False):
                continue
            if not ((getattr(device, "values", None) or {}).get("power_high_watts") or None):
                continue
            if callable(getattr(device, "evaluate", None)):
                hass.async_create_task(device.evaluate(), eager_start=False)

    def allocate_power(self, requests):
        """Stap 3: wraps core/power_allocation.py's pure allocate_house_power()
        with this House's own configured max_power_watts (None = geen begrenzing).
        requests: iterable of (key, priority, requested_watts).
        """
        from .core.power_allocation import allocate_house_power

        return allocate_house_power(requests, self.limit_watts)

    def allocate(self, hass, controller, demand):
        """No longer reduces anything (2026-12-22, per Beslissing 10 in
        docs/design/cv-ketelsturing-opentherm.md, confirmed by the owner on 2026-12-21).

        This used to be fase 4d's boiler fairness between rooms: a room with a higher
        house_priority number was asked less, by what lower-numbered rooms (and standalone
        devices) were already delivering. Beslissing 10 dropped that meaning: dividing the
        boiler over rooms is SAT's job, and house_priority now only orders which Euroms step
        down first when the house connection runs full (controller.py's
        _power_capped_stage). Keeping the old reduction was actively wrong, found in the
        pre-push review: it summed every other room's output_percent - an electric Eurom's
        stage and a valve's anticipation margin alike - and subtracted that from this
        device's own demand, so a radiator valve in one room could switch a Eurom in another
        room down. Within one room, Room.allocate() (fase 4c, room_priority) is unchanged.
        Kept as a method so callers and the decision log ("house_allocated") stay the same.
        """
        return demand

async def adopt_device_outdoor(hass, entry, house):
    """Once per device after the update to the house-only outdoor source (bouwplan V20).

    A device used to be able to set its own weather entity or outdoor sensor, which then
    won over the house's. Now every room takes the house's. An own source that is still
    in the device's options is moved: to the house when the house has none yet (nothing
    stops working), otherwise dropped with a notification when it differed from the
    house's. Returns what happened ("adopted", "dropped", "same") or None.
    """
    from homeassistant.components import persistent_notification

    from .const import CONF_OUTDOOR_SENSOR, CONF_OUTDOOR_WEATHER

    options = dict(entry.options)
    own_weather = options.pop(CONF_OUTDOOR_WEATHER, None) or None
    own_sensor = options.pop(CONF_OUTDOOR_SENSOR, None) or None
    if CONF_OUTDOOR_WEATHER not in entry.options and CONF_OUTDOOR_SENSOR not in entry.options:
        return None
    hass.config_entries.async_update_entry(entry, options=options)
    if not (own_weather or own_sensor):
        return None
    if not (house.outdoor_weather or house.outdoor_sensor):
        house.outdoor_weather, house.outdoor_sensor = own_weather, own_sensor
        await house.save(hass)
        result = "adopted"
        message = (f"{entry.title}: its own outdoor source ({own_weather or own_sensor}) is now the house's "
                   "outdoor source (House > Settings). Every room uses the house's outdoor temperature.")
    elif (own_weather, own_sensor) == (house.outdoor_weather, house.outdoor_sensor):
        return "same"
    else:
        result = "dropped"
        message = (f"{entry.title}: its own outdoor source ({own_weather or own_sensor}) is no longer used. "
                   f"Every room uses the house's outdoor source now ({house.outdoor_weather or house.outdoor_sensor}, "
                   "House > Settings).")
    persistent_notification.async_create(hass, message, title="Virtual Climate Controller",
                                         notification_id=f"{DOMAIN}_outdoor_{entry.entry_id}")
    return result


async def async_get_house(hass):
    """The one shared House for this hass instance, created and loaded on first use."""
    house = hass.data.get(f"{DOMAIN}_house")
    if house is None:
        house = hass.data[f"{DOMAIN}_house"] = House()
    await house.ensure_loaded(hass)
    return house
