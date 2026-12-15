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

from .const import DOMAIN

STORAGE_VERSION = 1


class House:
    def __init__(self):
        self.outdoor_weather = None
        self.outdoor_sensor = None
        self._store = None

    async def ensure_loaded(self, hass):
        if self._store is not None:
            return
        self._store = Store(hass, STORAGE_VERSION, f"{DOMAIN}_house")
        data = await self._store.async_load()
        if data:
            self.outdoor_weather = data.get("outdoor_weather")
            self.outdoor_sensor = data.get("outdoor_sensor")

    async def save(self, hass):
        if self._store is None:
            self._store = Store(hass, STORAGE_VERSION, f"{DOMAIN}_house")
        await self._store.async_save({"outdoor_weather": self.outdoor_weather, "outdoor_sensor": self.outdoor_sensor})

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
