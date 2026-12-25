"""Settings that belong to the room, not to one device (bouwplan V23-V25, 2026-12-23).

A room learns as one (room.py: one shared Learner) and has one temperature, so these
settings are one value per room:

- the intervention factor and the strategy (learning or band control): the room's demand
  is one number, so it cannot depend on which device's factor happens to be read first;
- Keep learning: one shared learner, so "off" on one device and "on" on another meant the
  room kept learning anyway;
- House priority and the room power limit: the order and the budget of the room as a whole;
- the room sensors: one room, one temperature, measured by one list of sensors.

Where they are stored (the owner's choice, V24: one place, in the backend, never the UI and
never a copy per device):

- a device in a Home Assistant area: in that room's own Store,
  ``virtual_climate_controller_room_<area_id>_settings`` (room.py), next to the room's learner;
- a device without an area is a room of one: in its own settings Store, as before.

A device reads them through ``ctrl.room_settings`` and changes them through
``ctrl.set_room_setting`` (or the room's ``set_setting``), which saves them in that one place
and lets every device of the room act on the change. Nothing in a device keeps a copy of a
room's value: a device that joins a room drops its own copy (room.py's adopt_settings), a
device that leaves a room keeps the room's values as its own (it is a room of one then).
"""
from __future__ import annotations

import copy

from .const import CONF_ROOM_SENSORS, DEFAULTS, DOMAIN

ROOM_NUMBERS = ("intervention", "house_priority", "room_max_power_watts")
STRATEGIES = ("learning", "band")
# V37 (bouwplan, 2026-12-23): radiatoren zonder kraan in deze ruimte. Alleen namen: VCC stuurt
# er niets mee aan en ze tellen niet mee voor SAT of de vraag van de ruimte.
RADIATORS = "radiators_no_valve"
MAX_RADIATORS = 20
ROOM_KEYS = (*ROOM_NUMBERS, "strategy", "keep_learning", CONF_ROOM_SENSORS, RADIATORS)
LABELS = {"intervention": "intervention factor", "house_priority": "House priority",
          "room_max_power_watts": "room power limit", "strategy": "strategy", "keep_learning": "Keep learning",
          CONF_ROOM_SENSORS: "room sensors", RADIATORS: "radiators without valve"}


def defaults() -> dict:
    values = {key: float(DEFAULTS[key]) for key in ROOM_NUMBERS}
    values.update({"strategy": "learning", "keep_learning": True, CONF_ROOM_SENSORS: [], RADIATORS: []})
    return values


def _sensor(item) -> dict:
    if isinstance(item, str):
        item = {"entity_id": item}
    entity_id = str(item.get("entity_id", ""))
    if not entity_id.startswith("sensor."):
        raise ValueError(f"Not a sensor: {entity_id!r}")
    return {"entity_id": entity_id, "include": bool(item.get("include", True)),
            "weight": float(item.get("weight", 1.0)), "correction": float(item.get("correction", 0.0))}


def radiator_names(value) -> list:
    """Radiators without a valve: a list of names. The same rule for a room and for an HA room in the house."""
    if not isinstance(value, list):
        raise ValueError("Radiators without valve must be a list of names")
    names = []
    for item in value:
        if not isinstance(item, str) or not item.strip():
            raise ValueError("A radiator needs a name")
        names.append(item.strip())
    if len(names) > MAX_RADIATORS:
        raise ValueError(f"At most {MAX_RADIATORS} radiators without valve per room")
    if any(len(name) > 40 for name in names):
        raise ValueError("A radiator name is at most 40 characters")
    if len(set(names)) != len(names):
        raise ValueError("A radiator is listed twice")
    return names


def normalize(key, value):
    """The stored form of one room setting; ValueError if it cannot be one."""
    if key in ROOM_NUMBERS:
        from .number import SPECS

        name, low, high, _step, unit = SPECS[key]
        number = float(value)
        if not low <= number <= high:
            raise ValueError(f"{name} must be between {low} and {high} {unit}".strip())
        return number
    if key == "strategy":
        if value not in STRATEGIES:
            raise ValueError(f"Unknown strategy {value!r}")
        return value
    if key == "keep_learning":
        return bool(value)
    if key == RADIATORS:
        return radiator_names(value)
    if key == CONF_ROOM_SENSORS:
        sensors = [_sensor(item) for item in value or []]
        ids = [s["entity_id"] for s in sensors]
        if len(ids) != len(set(ids)):
            raise ValueError("A sensor is listed twice")
        return sensors
    raise ValueError(f"Not a room setting: {key!r}")


def from_saved(saved: dict, options: dict | None = None) -> tuple[dict, bool]:
    """A device's own stored room settings (a room of one, or from before rooms kept their
    own), on top of the defaults. Room sensors from before 0.10 sit in the config entry's
    options. Returns (settings, whether the device stored any of them)."""
    values = defaults()
    found = False
    sources = [dict(saved or {})]
    if options and CONF_ROOM_SENSORS in options and CONF_ROOM_SENSORS not in sources[0]:
        sources[0][CONF_ROOM_SENSORS] = options[CONF_ROOM_SENSORS]
    for key in ROOM_KEYS:
        if key not in sources[0]:
            continue
        try:
            values[key] = normalize(key, sources[0][key])
        except (TypeError, ValueError):
            continue  # a broken value never breaks setup: the default stays
        found = True
    return values, found


def clone(values: dict) -> dict:
    return copy.deepcopy(values)


def text(key, value) -> str:
    if key == CONF_ROOM_SENSORS:
        return ", ".join(item["entity_id"] for item in value or []) or "none"
    if key == "keep_learning":
        return "on" if value else "off"
    if key == RADIATORS:
        return ", ".join(value or []) or "none"
    return str(value)


def differences(old: dict, new: dict) -> list:
    """[(label, old text, new text)] for every room setting that differs."""
    return [(LABELS[key], text(key, old.get(key)), text(key, new.get(key)))
            for key in ROOM_KEYS if old.get(key) != new.get(key)]


def notify(hass, room, source, report) -> None:
    """One notice for the whole room: which device had which value, and what the room uses."""
    from homeassistant.components import persistent_notification
    from homeassistant.helpers import area_registry as ar

    area = ar.async_get(hass).async_get_area(room.area_id)
    lines = [f"- {name}: " + "; ".join(f"{label} {old} → {new}" for label, old, new in changes)
             for name, changes in report]
    origin = f", taken from {source}" if source else ""
    message = (f"Room {area.name if area else room.area_id}: these settings are one value per room and "
               f"are kept by the room now{origin}:\n" + "\n".join(lines))
    persistent_notification.async_create(hass, message, title="Virtual Climate Controller",
                                         notification_id=f"{DOMAIN}_room_settings_{room.area_id}")
