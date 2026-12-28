"""Gezondheidscheck: a read-only review of the whole setup, with where to fix each point.

It checks what a good, optimal setup needs (house maximum, P1 meter, outdoor reading,
room sensors, room maxima, priorities, the high setting per Eurom, reachable devices) and
passes on the warnings the heaters already raise (measuring.py). It changes nothing.

`findings(house, rooms)` is pure over plain data and is what the tests use; `collect(hass)`
builds that data from the live controllers. The panel shows each finding in the one
notice style (docs/dashboard-richtlijnen.md): fault (red) = a real error, limit (orange) =
a missing maximum or reading or a limit that intervenes, info = a suggestion.
"""
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar

from .const import BACKEND_CV_ZONE, BACKEND_ELECTRIC_SETPOINT, BACKEND_STAGE, DOMAIN
from .house import async_get_house
from .panel_data import display_name, room_area

FAULT, LIMIT, INFO = "fault", "limit", "info"

# A heater's own measurement warnings (measuring.py) reach the check unchanged, with this kind.
MEASUREMENT_KIND = {
    "sensor_shared": FAULT,
    "room_sensor_unavailable": LIMIT,
    "reads_too_warm_often": LIMIT,
    "safety_net_active": LIMIT,
}


def _f(kind, code, scope, key, name=None, **params):
    return {"kind": kind, "code": code, "scope": scope, "key": key, "name": name, "params": params}


def findings(house: dict, rooms: list[dict]) -> list[dict]:
    """The checks, in the order the panel shows them: house, then rooms, then devices.

    house: {max_power_watts, p1_power_sensor, outdoor_weather, outdoor_sensor}
    rooms: [{key, name, house_priority, room_max_power_watts, sensors: [entity_id, ...],
             devices: [{entry_id, name, backend_kind, power_high_watts, available,
                        learned_samples, warnings: [{code, ...}, ...]}]}]
    """
    out = []
    # Rood (FAULT): moet gekoppeld of ingesteld zijn voordat de regeling klopt.
    # Oranje (LIMIT): een waarschuwing, de regeling werkt maar niet optimaal.
    # Info (INFO): een suggestie.
    if house.get("max_power_watts") in (None, 0):
        out.append(_f(FAULT, "house_max_missing", "house", "house"))
    if not house.get("p1_power_sensor"):
        out.append(_f(FAULT, "house_p1_missing", "house", "house"))
    if not (house.get("outdoor_weather") or house.get("outdoor_sensor")):
        out.append(_f(LIMIT, "outdoor_missing", "house", "house"))

    priorities = {r.get("house_priority") or 0 for r in rooms}
    if len(rooms) > 1 and len(priorities) == 1:
        out.append(_f(INFO, "priorities_equal", "house", "priorities"))

    for room in rooms:
        key, name = room["key"], room.get("name") or room["key"]
        devices = room.get("devices") or []
        has_stage = any(d.get("backend_kind") == BACKEND_STAGE for d in devices)
        configured = room.get("sensors") or []
        unusable = set(room.get("sensors_unusable") or [])
        usable = [s for s in configured if s not in unusable]
        if not usable:
            # Rood alleen als de ruimte geen kamermeting heeft. Meldt een kraan er wel een, dan is het oranje.
            # Alleen een kraan telt als kamermeting (de eigenaar, 2026-12-24). Een thermostaat of kachel
            # die een temperatuur meldt, telt niet: die ruimte blijft rood.
            if any(d.get("temperature") is not None and d.get("backend_kind") == BACKEND_CV_ZONE for d in devices):
                out.append(_f(LIMIT, "room_sensor_device_only", "room", key, name))
            else:
                out.append(_f(FAULT, "room_sensor_missing", "room", key, name))
        elif unusable:
            # Een van de kamersensoren is weg of onbeschikbaar, een andere werkt nog: oranje, en het zegt welke.
            out.append(_f(LIMIT, "room_sensor_gone", "room", key, name, missing=len(unusable)))
        if has_stage and len(devices) > 1 and not room.get("room_max_power_watts"):
            out.append(_f(LIMIT, "room_max_missing", "room", key, name))
        for device in devices:
            dname, dkey = device.get("name") or device["entry_id"], device["entry_id"]
            if device.get("available") is False:
                out.append(_f(FAULT, "device_unavailable", "device", dkey, dname))
            # Een kachel of elektrische thermostaat zonder vermogen op Hoog telt niet in de huisgrens: die zet VCC dan
            # nooit af. Daarom voor beide meldingen, niet alleen voor de Euroms.
            if device.get("backend_kind") in (BACKEND_STAGE, BACKEND_ELECTRIC_SETPOINT) and not device.get("power_high_watts"):
                out.append(_f(FAULT, "power_high_missing", "device", dkey, dname))
            if device.get("backend_kind") == BACKEND_STAGE and not device.get("learned_samples"):
                out.append(_f(INFO, "learning_not_started", "device", dkey, dname))
            for warning in device.get("warnings") or []:
                code = warning.get("code")
                out.append(_f(MEASUREMENT_KIND.get(code, LIMIT), code, "device", dkey, dname,
                              **{k: v for k, v in warning.items() if k != "code"}))
    return out


async def collect(hass: HomeAssistant) -> dict:
    """The live data for findings(): the house and every room with its devices (plain values)."""
    house = await async_get_house(hass)
    house_data = {
        "max_power_watts": house.max_power_watts,
        "p1_power_sensor": house.p1_power_sensor,
        "outdoor_weather": house.outdoor_weather,
        "outdoor_sensor": house.outdoor_sensor,
    }
    ctrls = [c for c in hass.data.get(DOMAIN, {}).values() if hasattr(c, "source")]
    areas = {a.id: a.name for a in ar.async_get(hass).async_list_areas()}

    grouped: dict[str, list] = {}
    for ctrl in ctrls:
        key = room_area(hass, ctrl) or ctrl.entry.entry_id
        grouped.setdefault(key, []).append(ctrl)

    rooms = []
    for key, members in grouped.items():
        first = members[0]
        name = areas.get(key) or display_name(hass, first)
        devices = [_device(hass, c) for c in members]
        sensors = sorted({s.entity_id for s in first.measurement.group if s.include and s.weight > 0})
        rooms.append({
            "key": key,
            "name": name,
            "house_priority": _setting(first, "house_priority") or 0,
            "room_max_power_watts": _setting(first, "room_max_power_watts"),
            "sensors": sensors,
            "sensors_unusable": [s for s in sensors if not _sensor_usable(hass, s)],
            "devices": devices,
        })
    return {"house": house_data, "rooms": sorted(rooms, key=lambda r: str(r["name"]).lower())}


def _setting(ctrl, key):
    try:
        return ctrl.setting(key)
    except (AttributeError, KeyError):
        return None


def _sensor_usable(hass, entity_id: str) -> bool:
    """A room sensor counts when HA has it and it gives a value (not gone, not unavailable)."""
    state = hass.states.get(entity_id)
    return state is not None and state.state not in ("unavailable", "unknown")


def _high_watts(backend_kind, values):
    """Vermogen op Hoog telt voor een Eurom (stage) en voor een elektrische thermostaat/kachel."""
    if backend_kind not in (BACKEND_STAGE, BACKEND_ELECTRIC_SETPOINT):
        return None
    return (values or {}).get("power_high_watts")


def _device(hass, ctrl):
    state = hass.states.get(ctrl.source) if ctrl.source else None
    available = state is not None and state.state != "unavailable"
    learner = getattr(ctrl, "learner", None)
    return {
        "entry_id": ctrl.entry.entry_id,
        "name": display_name(hass, ctrl),
        "backend_kind": ctrl.backend_kind,
        "power_high_watts": _high_watts(ctrl.backend_kind, ctrl.values),
        "available": available,
        "temperature": getattr(ctrl, "current", None),
        "learned_samples": getattr(learner, "samples", 0) if learner is not None else 0,
        "warnings": list(ctrl.measurement.warnings),
    }
