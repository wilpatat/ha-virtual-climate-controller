"""The action ``virtual_climate_controller.set_room_setting`` (bouwplan V25, the owner,
2026-12-23): change one setting of a room (room_settings.py) from an automation or script.

A room has no Home Assistant device or entities of its own (the owner's choice: no extra
devices); this action is how an automation reaches the room's settings. The room is named by
its Home Assistant area, or - for a device without an area, a room of one - by the VCC
climate entity of that device.
"""
from __future__ import annotations

import voluptuous as vol
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import entity_registry as er

from . import room_settings as rs
from .const import CONF_ROOM_SENSORS, DOMAIN

SERVICE = "set_room_setting"
SCHEMA = vol.Schema({
    vol.Optional("area_id"): cv.string,
    vol.Optional("entity_id"): cv.entity_id,
    vol.Required("setting"): vol.In(rs.ROOM_KEYS),
    vol.Required("value"): object,
})


def find_controller(hass: HomeAssistant, area_id=None, entity_id=None):
    """A device of the room: the first member of the area's room, or the device whose VCC
    climate entity this is. None if there is none."""
    controllers = [c for c in hass.data.get(DOMAIN, {}).values() if hasattr(c, "room_settings")]
    if area_id:
        return next((c for c in controllers if c.room is not None and c.room.area_id == area_id), None)
    if entity_id:
        entry = er.async_get(hass).async_get(entity_id)
        if entry is None or entry.platform != DOMAIN:
            return None
        return hass.data.get(DOMAIN, {}).get(entry.config_entry_id)
    return None


def _value(setting, value):
    if setting == "keep_learning":
        return cv.boolean(value)
    if setting == CONF_ROOM_SENSORS:
        return [value] if isinstance(value, str) else value
    return value


def async_register(hass: HomeAssistant) -> None:
    async def _set(call: ServiceCall) -> None:
        area_id, entity_id = call.data.get("area_id"), call.data.get("entity_id")
        if bool(area_id) == bool(entity_id):
            raise ServiceValidationError("Give the room as area_id, or a VCC climate entity as entity_id (one of the two)")
        ctrl = find_controller(hass, area_id, entity_id)
        if ctrl is None:
            raise ServiceValidationError(f"No VCC device in {area_id or entity_id}")
        setting = call.data["setting"]
        try:
            await ctrl.set_room_setting(setting, _value(setting, call.data["value"]))
        except (TypeError, ValueError, vol.Invalid) as err:
            raise ServiceValidationError(f"{rs.LABELS[setting]}: {err}") from err

    hass.services.async_register(DOMAIN, SERVICE, _set, schema=SCHEMA)
