"""Estimated electric use of the heaters: per heater, per room and for the house.

The power is the heater's wattage on High times the stage it is really on (not what it was asked,
and not the setpoint against the room), so it also counts a heater switched by hand. It is an
estimate, not a measurement: the sensors say so in their name. Power (W) and energy (kWh) sensors
in the form Home Assistant's energy dashboard takes. Gas stays a house value (sensor.py).
"""
from __future__ import annotations

import asyncio
import time
from datetime import timedelta

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity, SensorStateClass
from homeassistant.const import UnitOfEnergy, UnitOfPower, UnitOfVolume
from homeassistant.core import callback
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import BACKEND_CV_ZONE, BACKEND_ELECTRIC_SETPOINT, BACKEND_SETPOINT, BACKEND_STAGE, DOMAIN
from .core.energy import EnergyCounter
from .house import async_get_house
from .names import TranslatedName
from .panel_data import room_area

CONSUMPTION = f"{DOMAIN}_consumption"
ELECTRIC_KINDS = (BACKEND_STAGE, BACKEND_ELECTRIC_SETPOINT)
HOUSE = "house"
INTERVAL = timedelta(minutes=1)
SAVE_DELAY = 30  # shorter than the interval: a delayed save asked again before it is due moves on


def _area_name(hass, area_id):
    area = ar.async_get(hass).async_get_area(area_id) if area_id else None
    return area.name if area else None


class Consumption:
    """One counter for all heaters; the sensors only show what it holds."""

    def __init__(self, hass):
        self.hass = hass
        self.counter = EnergyCounter()
        self.watts = {}        # key -> W now; a key without any wattage set is absent
        self.incomplete = set()  # keys with a heater whose wattage is not set
        self.members = {}      # room or house key -> heater names
        self.today = {}        # heater -> today's count of the panel (core/energy_estimate.py)
        self._listeners = []
        self._add_entities = None
        self._hosted = set()
        self.house = None
        self._store = Store(hass, 1, CONSUMPTION)
        self._loaded = False
        self._lock = asyncio.Lock()
        self._unsub = None

    async def load(self):
        async with self._lock:
            if self._loaded:
                return
            data = await self._store.async_load()
            self.counter = EnergyCounter((data or {}).get("kwh"))
            self.today = dict((data or {}).get("today") or {})
            self._unsub = async_track_time_interval(self.hass, self._on_interval, INTERVAL, cancel_on_shutdown=True)
            self._loaded = True

    async def stop(self):
        if self._unsub is not None:
            self._unsub()
            self._unsub = None
        await self._store.async_save(self._data())

    def _data(self):
        return {"kwh": dict(self.counter.totals), "today": dict(self.today)}

    def heaters(self):
        return [c for c in self.hass.data.get(DOMAIN, {}).values()
                if getattr(c, "backend_kind", None) in ELECTRIC_KINDS and getattr(c, "started", False)]

    @callback
    def _on_interval(self, now):
        self.tick()
        self._store.async_delay_save(self._data, SAVE_DELAY)

    @callback
    def tick(self):
        watts, incomplete, members = {}, set(), {}
        day = dt_util.now().date()
        for ctrl in self.heaters():
            area_id = room_area(self.hass, ctrl)
            keys = [HOUSE] + ([f"room:{area_id}"] if area_id else [])
            for key in keys:
                members.setdefault(key, []).append(ctrl.name)
            used = ctrl.estimated_watts()
            ctrl.energy.update(time.monotonic(), used, day)
            self.today[ctrl.source] = ctrl.energy.state()
            if not ctrl.values.get("power_high_watts"):
                incomplete.update([ctrl.source, *keys])
                continue
            now_watts = round(used)
            watts[ctrl.source] = now_watts
            for key in keys:
                watts[key] = watts.get(key, 0) + now_watts
        self.counter.tick(dt_util.utcnow().timestamp(), watts)
        self.watts, self.incomplete, self.members = watts, incomplete, members
        self._add_shared()
        for listener in list(self._listeners):
            listener()

    def energy(self, key):
        total = self.counter.totals.get(key)
        return None if total is None else round(total, 3)

    def listen(self, listener):
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener) if listener in self._listeners else None

    # --- room and house sensors, hosted by one entry like the tapwater sensor ----
    def host(self, add_entities):
        self._add_entities = add_entities
        self._hosted = set()

    def drop_host(self):
        self._add_entities = None
        self._hosted = set()

    def _add_shared(self):
        if self._add_entities is None:
            return
        entities = []
        for ctrl in self.hass.data.get(DOMAIN, {}).values():
            if self.house is None or getattr(ctrl, "backend_kind", None) not in (BACKEND_SETPOINT, BACKEND_CV_ZONE):
                continue
            area_id = room_area(self.hass, ctrl)
            if area_id and f"gas:{area_id}" not in self._hosted:
                self._hosted.add(f"gas:{area_id}")
                entities.append(RoomGas(self, area_id))
        for key in self.members:
            if key in self._hosted:
                continue
            self._hosted.add(key)
            if key == HOUSE:
                entities += [HousePower(self), HouseEnergy(self)]
            else:
                area_id = key.split(":", 1)[1]
                entities += [RoomPower(self, area_id), RoomEnergy(self, area_id)]
        if entities:
            self._add_entities(entities)


async def async_get_consumption(hass):
    meter = hass.data.get(CONSUMPTION)
    if meter is None:
        meter = hass.data[CONSUMPTION] = Consumption(hass)
    await meter.load()
    return meter


async def async_setup_sensors(hass, entry, ctrl, async_add_entities, host):
    """The heater's own two sensors; the hosting entry also carries those of the rooms and the house."""
    meter = await async_get_consumption(hass)
    if host:
        meter.house = await async_get_house(hass)
        meter.host(async_add_entities)
    if ctrl.backend_kind in ELECTRIC_KINDS:
        ctrl.energy.restore(meter.today.get(ctrl.source), dt_util.now().date())
        async_add_entities([HeaterPower(meter, ctrl), HeaterEnergy(meter, ctrl)])
        seen = []

        @callback
        def _changed():
            # A heater reports many things; only another power is worth counting all heaters again.
            now = (ctrl.estimated_watts(), ctrl.values.get("power_high_watts"))
            if seen != [now]:
                seen[:] = [now]
                meter.tick()

        entry.async_on_unload(ctrl.subscribe(_changed))
    meter.tick()


class _Estimate(TranslatedName, SensorEntity):
    _attr_should_poll = False

    def __init__(self, meter, key):
        self._meter = meter
        self._key = key

    async def async_added_to_hass(self):
        self.async_on_remove(self._meter.listen(self.async_write_ha_state))

    def _attributes(self):
        attrs = {"estimated": True}
        if self._key in self._meter.incomplete:
            attrs["incomplete"] = True  # a heater without its wattage on High is not counted
        return attrs


class _Power(_Estimate):
    _attr_device_class = SensorDeviceClass.POWER
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_native_unit_of_measurement = UnitOfPower.WATT
    _attr_suggested_display_precision = 0

    @property
    def native_value(self):
        return self._meter.watts.get(self._key)


class _Energy(_Estimate):
    _attr_device_class = SensorDeviceClass.ENERGY
    _attr_state_class = SensorStateClass.TOTAL_INCREASING
    _attr_native_unit_of_measurement = UnitOfEnergy.KILO_WATT_HOUR
    _attr_suggested_display_precision = 2

    @property
    def native_value(self):
        return self._meter.energy(self._key)


class _Heater(_Estimate):
    def __init__(self, meter, ctrl, suffix, name):
        super().__init__(meter, ctrl.source)
        self.ctrl = ctrl
        self._id_name = name
        self._attr_translation_key = suffix
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}_{suffix}"
        self._attr_device_info = {"identifiers": {(DOMAIN, ctrl.entry.entry_id)}}

    @property
    def extra_state_attributes(self):
        return {**self._attributes(), "area": _area_name(self.hass, room_area(self.hass, self.ctrl))}


class HeaterPower(_Heater, _Power):
    def __init__(self, meter, ctrl):
        super().__init__(meter, ctrl, "estimated_power", "Estimated power")


class HeaterEnergy(_Heater, _Energy):
    def __init__(self, meter, ctrl):
        super().__init__(meter, ctrl, "estimated_energy", "Estimated energy")


class _Room(_Estimate):
    def __init__(self, meter, area_id, suffix, name):
        super().__init__(meter, f"room:{area_id}")
        self._area_id = area_id
        area_name = _area_name(meter.hass, area_id) or area_id
        self._id_name = f"{area_name} {name}"
        self._attr_translation_key = f"room_{suffix}"
        self._attr_translation_placeholders = {"room": area_name}
        self._attr_unique_id = f"{DOMAIN}_room_{area_id}_{suffix}"
        self._attr_device_info = {"identifiers": {(DOMAIN, "house")}, "name": "VCC Huis"}

    async def async_added_to_hass(self):
        await super().async_added_to_hass()
        # The sensor belongs to the room, not to where the house device is.
        registry = er.async_get(self.hass)
        entry = registry.async_get(self.entity_id)
        if entry is not None and entry.area_id is None and ar.async_get(self.hass).async_get_area(self._area_id):
            registry.async_update_entity(self.entity_id, area_id=self._area_id)

    @property
    def extra_state_attributes(self):
        return {**self._attributes(), "area": _area_name(self.hass, self._area_id),
                "heaters": sorted(self._meter.members.get(self._key, []))}


class RoomPower(_Room, _Power):
    def __init__(self, meter, area_id):
        super().__init__(meter, area_id, "estimated_power", "estimated power")


class RoomEnergy(_Room, _Energy):
    def __init__(self, meter, area_id):
        super().__init__(meter, area_id, "estimated_energy", "estimated energy")


class RoomGas(_Room):
    """The room's estimated part of the heating gas, counted up (core/gas_shares.py)."""

    _attr_device_class = SensorDeviceClass.GAS
    _attr_state_class = SensorStateClass.TOTAL_INCREASING
    _attr_native_unit_of_measurement = UnitOfVolume.CUBIC_METERS
    _attr_suggested_display_precision = 2

    def __init__(self, meter, area_id):
        super().__init__(meter, area_id, "estimated_gas", "estimated gas")

    async def async_added_to_hass(self):
        await super().async_added_to_hass()
        self.async_on_remove(self._meter.house.add_hot_water_listener(self.async_write_ha_state))

    @property
    def native_value(self):
        return round(self._meter.house.gas_shares.rooms.get(self._area_id, 0.0), 3)

    @property
    def extra_state_attributes(self):
        return {"estimated": True, "area": _area_name(self.hass, self._area_id)}


class _House(_Estimate):
    def __init__(self, meter, suffix, name):
        super().__init__(meter, HOUSE)
        self._id_name = name
        self._attr_translation_key = f"house_{suffix}"
        self._attr_unique_id = f"{DOMAIN}_house_{suffix}"
        self._attr_device_info = {"identifiers": {(DOMAIN, "house")}, "name": "VCC Huis"}

    @property
    def extra_state_attributes(self):
        return {**self._attributes(), "heaters": sorted(self._meter.members.get(HOUSE, []))}


class HousePower(_House, _Power):
    def __init__(self, meter):
        super().__init__(meter, "estimated_power", "Electric heating estimated power")


class HouseEnergy(_House, _Energy):
    def __init__(self, meter):
        super().__init__(meter, "estimated_energy", "Electric heating estimated energy")
