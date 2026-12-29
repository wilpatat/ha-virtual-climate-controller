"""Gezondheidscheck: a read-only review of the whole setup, with where to fix each point.

It checks what a good, optimal setup needs (house maximum, P1 meter, outdoor reading,
room sensors, room maxima, priorities, the high setting per Eurom, reachable devices) and
passes on the warnings the heaters already raise (measuring.py). It changes nothing.

`findings(house, rooms)` is pure over plain data and is what the tests use; `collect(hass)`
builds that data from the live controllers. The panel shows each finding in the one
notice style (docs/dashboard-richtlijnen.md): fault (red) = a real error, limit (orange) =
a missing maximum or reading or a limit that intervenes, info = a suggestion.
"""
from homeassistant.util import dt as dt_util
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar

from .const import BACKEND_CV_ZONE, BACKEND_ELECTRIC_SETPOINT, BACKEND_SETPOINT, BACKEND_STAGE, DOMAIN
from .core.energy import room_kwh
from .house import async_get_house
from .panel_data import display_name, room_area

FAULT, LIMIT, INFO = "fault", "limit", "info"

# A heater's own measurement warnings (measuring.py) reach the check unchanged, with this kind.
MEASUREMENT_KIND = {
    "sensor_shared": FAULT,
    "room_sensor_unavailable": LIMIT,
    "room_sensor_frozen": LIMIT,
    "reads_too_warm_often": LIMIT,
    "safety_net_active": LIMIT,
}


# Below this much heating today a room taking most of it says nothing.
MOST_MIN_KWH = 5


def _f(kind, code, scope, key, name=None, **params):
    return {"kind": kind, "code": code, "scope": scope, "key": key, "name": name, "params": params}


def _crowded_priorities(house: dict, rooms: list[dict]) -> list[dict]:
    """A house priority whose heaters together ask more than the whole house may use. In a shortage that
    level shares what there is over all its rooms, so each gets little and it gets warm slowly or nowhere
    (the lowest number goes first; equal numbers share)."""
    available = house.get("limit_watts") or house.get("max_power_watts")
    if not available:
        return []
    levels: dict[int, list] = {}
    for room in rooms:
        watts = sum(d.get("power_high_watts") or 0 for d in room.get("devices") or [])
        if watts:
            levels.setdefault(int(room.get("house_priority") or 0), []).append(watts)
    return [_f(LIMIT, "priority_group_big", "house", "priorities", priority=level, rooms=len(watts),
               demand_watts=round(sum(watts)), limit_watts=round(available))
            for level, watts in sorted(levels.items()) if len(watts) > 1 and sum(watts) > available]


def findings(house: dict, rooms: list[dict]) -> list[dict]:
    """The checks, in the order the panel shows them: house, then rooms, then devices.

    house: {max_power_watts, p1_power_sensor, p1_fresh, outdoor_weather, outdoor_sensor}
    rooms: [{key, name, house_priority, room_max_power_watts, sensors: [entity_id, ...],
             devices: [{entry_id, name, backend_kind, power_high_watts, available,
                        learned_samples, warnings: [{code, ...}, ...]}]}]
    """
    out = []
    # Rood (FAULT): moet gekoppeld of ingesteld zijn voordat de regeling klopt.
    # Oranje (LIMIT): een waarschuwing, de regeling werkt maar niet optimaal.
    # Info (INFO): een suggestie.
    # Huisgrens, P1 en huisprioriteiten gaan alleen over elektrische verwarming: een huis met alleen
    # een ketel krijgt daar geen meldingen over.
    electric = any(d.get("backend_kind") in (BACKEND_STAGE, BACKEND_ELECTRIC_SETPOINT)
                   for r in rooms for d in r.get("devices") or [])
    if electric:
        if house.get("p1_phase_silent"):
            out.append(_f(LIMIT, "p1_phase_silent", "house", "house"))
        if house.get("max_power_watts") in (None, 0):
            out.append(_f(FAULT, "house_max_missing", "house", "house"))
        if not house.get("p1_power_sensor"):
            out.append(_f(FAULT, "house_p1_missing", "house", "house"))
        elif house.get("p1_fresh") is False:
            out.append(_f(LIMIT, "house_p1_silent", "house", "house"))
    if not (house.get("outdoor_weather") or house.get("outdoor_sensor")):
        out.append(_f(LIMIT, "outdoor_missing", "house", "house"))
    elif house.get("outdoor_fresh") is False:
        out.append(_f(LIMIT, "outdoor_silent", "house", "house"))

    if house.get("gas_sensor") and house.get("water_sensors") and not house.get("gas_per_liter"):
        out.append(_f(INFO, "gas_liter_missing", "house", "house"))
    used = [(r.get("use_kwh") or 0, r) for r in rooms]
    total = sum(u for u, _r in used)
    if total >= MOST_MIN_KWH and len([u for u, _r in used if u > 0]) >= 3:
        most, room = max(used, key=lambda pair: pair[0])
        if most > total / 2:
            out.append(_f(INFO, "room_uses_most", "room", room["key"], room.get("name") or room["key"],
                          percent=5 * round(most / total * 20)))
    for code in ("gas_silent", "water_silent", "boiler_silent"):
        if house.get(code):
            out.append(_f(LIMIT, code, "house", "house"))

    p1, maximum = house.get("p1_watts"), house.get("max_power_watts")
    if electric and p1 is not None and maximum and p1 > maximum:
        out.append(_f(LIMIT, "house_overload", "house", "priorities", p1_watts=round(p1), max_watts=round(maximum)))

    crowded = _crowded_priorities(house, rooms)
    out.extend(crowded)
    priorities = {r.get("house_priority") or 0 for r in rooms}
    if electric and len(rooms) > 1 and len(priorities) == 1 and not crowded:
        out.append(_f(INFO, "priorities_equal", "house", "priorities"))

    for room in rooms:
        key, name = room["key"], room.get("name") or room["key"]
        devices = room.get("devices") or []
        has_stage = any(d.get("backend_kind") == BACKEND_STAGE for d in devices)
        configured = room.get("sensors") or []
        unusable = set(room.get("sensors_unusable") or [])
        usable = [s for s in configured if s not in unusable]
        if not usable:
            # Rood alleen als de ruimte geen kamermeting heeft. Meldt een kraan of elektrische kachel er wel een,
            # dan is het oranje (de eigenaar, 2026-12-29). Een thermostaat die een temperatuur meldt, telt niet.
            if any(d.get("temperature") is not None and d.get("backend_kind") in (BACKEND_CV_ZONE, BACKEND_STAGE)
                   for d in devices):
                out.append(_f(LIMIT, "room_sensor_device_only", "room", key, name))
            else:
                out.append(_f(FAULT, "room_sensor_missing", "room", key, name))
        elif unusable:
            # Een van de kamersensoren is weg of onbeschikbaar, een andere werkt nog: oranje, en het zegt welke.
            out.append(_f(LIMIT, "room_sensor_gone", "room", key, name, missing=len(unusable)))
        # Geen temperatuur, terwijl er niet al staat dat de sensor ontbreekt.
        if room.get("temperature_unknown") and not any(f["code"] == "room_sensor_missing" and f["key"] == key for f in out):
            out.append(_f(LIMIT, "room_temperature_unknown", "room", key, name))
        if has_stage and len(devices) > 1 and not room.get("room_max_power_watts"):
            out.append(_f(LIMIT, "room_max_missing", "room", key, name))
        watts = [d.get("power_high_watts") or 0 for d in devices]
        limit = room.get("room_max_power_watts")
        if (limit and len([w for w in watts if w]) > 1 and sum(watts) > limit
                and len({d.get("room_priority") or 0 for d in devices if d.get("power_high_watts")}) == 1):
            out.append(_f(INFO, "room_priority_equal", "room", key, name,
                          demand_watts=round(sum(watts)), limit_watts=round(limit)))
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


def payload(data: dict) -> dict:
    """What the panel gets: the findings, plus what is linked where."""
    return {
        "findings": findings(data["house"], data["rooms"]),
        "house": data["house"],
        "rooms": [{**{k: r[k] for k in ("key", "name", "sensors", "sensors_unusable", "house_priority", "room_max_power_watts")},
                   "devices": [{k: d[k] for k in ("entry_id", "name", "backend_kind", "available",
                                                  "power_high_watts", "learned_samples")}
                               for d in r["devices"]]} for r in data["rooms"]],
    }


def signature(out: dict) -> str:
    """What makes a new message worth sending. Running numbers (phase loads, learned samples) are left
    out; they come along with the periodic check."""
    house = {k: v for k, v in out["house"].items() if k not in ("phases", "phase_quiet_hours", "p1_watts")}
    rooms = [(r["key"], r["sensors_unusable"], r["house_priority"], r["room_max_power_watts"],
              [(d["entry_id"], d["available"], d["power_high_watts"]) for d in r["devices"]]) for r in out["rooms"]]
    return repr((out["findings"], house, rooms))


def watched_entities(hass: HomeAssistant, data: dict) -> set:
    """The entities whose change can change a finding."""
    house = data["house"]
    out = {c.source for c in hass.data.get(DOMAIN, {}).values() if getattr(c, "source", None)}
    out.update(s for r in data["rooms"] for s in r["sensors"])
    out.update(e for e in (house.get("p1_power_sensor"), house.get("gas_sensor"), house.get("outdoor_sensor"),
                           house.get("outdoor_weather"), *house.get("water_sensors", []),
                           *house.get("boiler_sensors", [])) if e)
    return out


async def collect(hass: HomeAssistant) -> dict:
    """The live data for findings(): the house and every room with its devices (plain values)."""
    house = await async_get_house(hass)
    house_data = {
        "max_power_watts": house.max_power_watts,
        "limit_watts": house.limit_watts,
        "p1_phase_silent": bool(house.silent_phases(hass)),
        "silent_phases": house.silent_phases(hass),
        "phase_quiet_hours": house.phase_quiet_hours(hass),
        "phases": house.energy_snapshot(hass)["p1_phases"],
        "has_phases": house._phase_states(hass) is not None,
        "hidden_phases": list(house.hidden_phases),
        # Wat er nu gemeten wordt, voor het tabje Controles (entiteiten; het paneel toont hun waarde).
        "gas_sensor": house.gas_sensor,
        "gas_per_liter": house.gas_per_liter_hot_water,
        "water_sensors": [e for e in (house.hot_water_flow_sensor, house.water_meter_sensor) if e],
        "boiler_sensors": [e for e in (house.sat_climate, house.supply_temp_sensor, house.return_temp_sensor,
                                       *house.boiler.values()) if e],
        "gas_silent": bool(house.gas_sensor) and not _sensor_usable(hass, house.gas_sensor),
        "water_silent": any(not _sensor_usable(hass, e)
                            for e in (house.hot_water_flow_sensor, house.water_meter_sensor) if e),
        "boiler_silent": any(not _sensor_usable(hass, e)
                             for e in (house.sat_climate, house.supply_temp_sensor, house.return_temp_sensor,
                                       *house.boiler.values()) if e),
        "p1_power_sensor": house.p1_power_sensor,
        "p1_watts": house.energy_snapshot(hass)["p1_power"],
        # Without a house maximum the meter is not used, so there is nothing to miss.
        "p1_fresh": house.max_power_watts is None or house.other_load_watts(hass) is not None,
        "outdoor_weather": house.outdoor_weather,
        "outdoor_sensor": house.outdoor_sensor,
        "outdoor_fresh": any(_sensor_usable(hass, e) for e in (house.outdoor_weather, house.outdoor_sensor) if e),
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
            "temperature_unknown": (all(d["temperature"] is None for d in devices)
                                    and not all(d["backend_kind"] == BACKEND_SETPOINT for d in devices)),
            "devices": devices,
            "use_kwh": room_kwh(
                sum(c.energy.wh_today for c in members if c.backend_kind in (BACKEND_STAGE, BACKEND_ELECTRIC_SETPOINT)) / 1000,
                sum(house.gas_shares.used(c.source, dt_util.now().date().isoformat()) for c in members),
                house.gas_kwh_per_m3),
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
    name = display_name(hass, ctrl)
    gone = ctrl.unreachable_valves() if getattr(ctrl, "zone_entities", None) else []
    if getattr(ctrl, "zone_entities", None):
        available = not gone  # any valve of a zone, not only the first
        if gone and len(gone) < len(ctrl.zone_entities):
            name = f"{name} ({', '.join(gone)})"
    learner = getattr(ctrl, "learner", None)
    return {
        "entry_id": ctrl.entry.entry_id,
        "name": name,
        "backend_kind": ctrl.backend_kind,
        "power_high_watts": _high_watts(ctrl.backend_kind, ctrl.values),
        "room_priority": _setting(ctrl, "room_priority") or 0,
        "available": available,
        "temperature": getattr(ctrl, "current", None),
        "learned_samples": getattr(learner, "samples", 0) if learner is not None else 0,
        "warnings": list(ctrl.measurement.warnings),
    }
