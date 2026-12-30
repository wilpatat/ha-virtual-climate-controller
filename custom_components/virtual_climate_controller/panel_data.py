"""What the VCC sidebar panel shows, as plain JSON-safe data.

Read-only: this module only reads controller attributes. Attributes that a
later phase adds (decision, measurement, learner) are optional, so the panel
works with and without them.
"""
from __future__ import annotations

import dataclasses
from datetime import date, datetime
from enum import Enum
import math

from homeassistant.core import HassJob, callback
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er
from homeassistant.util import dt as dt_util

from . import ha_compat
from .const import DOMAIN
from .room_settings import ROOM_NUMBERS
from .room import speaking_first

PANEL_SCHEMA = 1


def json_safe(value, depth=0):
    """Turn controller values into something the websocket can send."""
    if depth > 6:
        return None
    if value is None or isinstance(value, (bool, str, int)):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, Enum):
        return json_safe(value.value, depth + 1)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, dict):
        return {str(k): json_safe(v, depth + 1) for k, v in value.items()}
    if isinstance(value, (list, tuple, set)):
        return [json_safe(v, depth + 1) for v in value]
    if dataclasses.is_dataclass(value) and not isinstance(value, type):
        return {f.name: json_safe(getattr(value, f.name), depth + 1) for f in dataclasses.fields(value)}
    if hasattr(value, "__dict__"):
        return {k: json_safe(v, depth + 1) for k, v in vars(value).items() if not k.startswith("_")}
    return str(value)


def _optional(obj, *names):
    """Attributes of an optional controller part, missing ones left out."""
    if obj is None:
        return None
    out = {}
    for name in names:
        if hasattr(obj, name):
            out[name] = json_safe(getattr(obj, name))
    return out or None


def virtual_entity_id(hass, ctrl):
    registry = er.async_get(hass)
    return registry.async_get_entity_id("climate", DOMAIN, f"{DOMAIN}_{ctrl.source}")


def device_ids(hass, ctrl):
    """Device of the virtual climate (VCC) and of the physical Eurom, for links."""
    vcc = ha_compat.vcc_device(hass, ctrl.entry.entry_id)
    reg = er.async_get(hass).async_get(ctrl.source)
    return {"vcc": vcc.id if vcc else None, "eurom": reg.device_id if reg else None}


def vcc_device(hass, ctrl):
    return ha_compat.vcc_device(hass, ctrl.entry.entry_id)


def room_area(hass, ctrl):
    """The heater's room: the area of the VCC device, else that of the Eurom (entity, then device)."""
    vcc = vcc_device(hass, ctrl)
    if vcc and vcc.area_id:
        return vcc.area_id
    reg = er.async_get(hass).async_get(ctrl.source)
    if reg is None:
        return None
    if reg.area_id:
        return reg.area_id
    device = dr.async_get(hass).async_get(reg.device_id) if reg.device_id else None
    return device.area_id if device else None


def area_list(hass):
    """All Home Assistant areas, for the room bar and the room picker."""
    areas = [{"area_id": a.id, "name": a.name} for a in ar.async_get(hass).async_list_areas()]
    return sorted(areas, key=lambda a: str(a["name"]).lower())


def rooms_overview(hass):
    """Phase 5's CV-overzicht: per room, how much it is asking for right now,
    expected over the coming hour, and its share of the current total
    demand across every room - a read-only summary, no new control decisions.

    "Room" here is every Area with a VCC device (same grouping as room.py),
    plus every device without an Area as its own, standalone room, so no
    heater is silently left out of the overview. A room with several
    devices reports whichever member has a demand right now: per fase 4
    they already get the same 0-100 % room demand, so any one of them
    speaks for the room (see Controller.demand_percent, room.py).
    """
    grouped, standalone = {}, []
    for ctrl in hass.data.get(DOMAIN, {}).values():
        if not hasattr(ctrl, "source"):
            continue
        area_id = room_area(hass, ctrl)
        if area_id:
            grouped.setdefault(area_id, []).append(ctrl)
        else:
            standalone.append(ctrl)
    area_names = {a.id: a.name for a in ar.async_get(hass).async_list_areas()}
    rows = [_room_row(hass, area_id, area_names.get(area_id, area_id), ctrls) for area_id, ctrls in grouped.items()]
    rows += [_room_row(hass, ctrl.entry.entry_id, display_name(hass, ctrl), [ctrl]) for ctrl in standalone]
    # Ruimtes met alleen een radiator zonder kraan (huisinstellingen, radiators_no_valve): geen VCC-apparaat,
    # dus alleen een weergave in het paneel - geen verwarmingsbediening.
    house = hass.data.get(f"{DOMAIN}_house")
    for area_id, names in (getattr(house, "radiators_no_valve", None) or {}).items():
        if names and area_id not in grouped:
            row = _room_row(hass, area_id, area_names.get(area_id, area_id), [])
            sensor = house.radiator_sensors.get(area_id)
            row["radiator_sensor"] = sensor
            row["current_temperature"] = _sensor_temperature(hass, sensor)
            rows.append(row)
    # The share of the boiler's demand: an electric-only room takes none of it.
    cv = {r["key"]: (r["demand_percent"] or 0) if any(d["backend_kind"] in ("cv_zone", "setpoint") for d in r["devices"]) else 0
          for r in rows}
    total = sum(cv.values())
    for r in rows:
        r["share_percent"] = round(cv[r["key"]] / total * 100, 1) if total else 0.0
    return sorted(rows, key=lambda r: str(r["name"]).lower())


def _sensor_temperature(hass, entity_id):
    """The reading of a room sensor, or None when there is none or it is not a number."""
    state = hass.states.get(entity_id) if entity_id else None
    try:
        value = float(state.state) if state else None
    except ValueError:
        return None
    return value if value is None or math.isfinite(value) else None


def _sensors_down(hass, ctrls):
    """True when the room has its own sensors and none of them gives a value."""
    ids = {s.entity_id for c in ctrls if getattr(c, "measurement", None)
           for s in c.measurement.group if s.include and s.weight > 0}
    states = [hass.states.get(i) for i in ids]
    return bool(ids) and all(st is None or st.state in ("unavailable", "unknown") for st in states)


def _room_row(hass, key, name, ctrls):
    voices = speaking_first(ctrls)
    demand = next((c.demand_percent for c in voices if c.demand_percent is not None), None)
    expected = next((c.expected_demand_percent for c in voices if c.expected_demand_percent is not None), None)
    # Same already-computed values the card/climate entity uses (Controller.room_temperature,
    # .target), not a new measurement - see Controller.delta for the same pairing.
    current_temperature = next((c.room_temperature for c in ctrls if getattr(c, "room_temperature", None) is not None), None)
    # The room's own target (V27: a device set by hand keeps its own, so not just the first).
    room = next((c.room for c in ctrls if getattr(c, "room", None) is not None), None)
    target_temperature = room.target if room is not None else next(
        (c.target for c in ctrls if getattr(c, "target", None) is not None), None)
    # So the dev UI's Huis-overzicht can draw the CV-ketel/regelaar (backend_kind "setpoint",
    # e.g. the mock CV-thermostaat) as the boiler card instead of guessing from its name.
    backend_kind = next((c.backend_kind for c in ctrls if getattr(c, "backend_kind", None) is not None), None)
    devices = [row for c in ctrls for row in _device_rows(hass, c)]
    # The room-wide thermostat (fase 2's shared target, Room.broadcast_target): any one
    # member's virtual climate entity works to set it, since setting it there broadcasts
    # to the rest of the room - same entity vcc-panel.js's own "doel" stepper calls.
    climate_entity_id = next((eid for c in ctrls if (eid := virtual_entity_id(hass, c))), None)
    # Fase 4d/Stap F: house_priority is one number per house-wide allocation round, but
    # room.py's own Room.house_priority already treats it as a room-level setting - the
    # first member's value speaks for the whole room (see room.py, same reasoning). Mirror
    # that here: one value and one entry_id (to write it) per room, not one per device.
    # The room's own settings (room_settings.py), kept once by the room: any member reads them.
    settings = next((c.room_settings for c in ctrls if hasattr(c, "room_settings")), None)
    house_priority = json_safe(settings.get("house_priority")) if settings else None
    house_priority_entry_id = ctrls[0].entry.entry_id if ctrls else None
    return {"key": key, "name": name, "demand_percent": demand, "expected_demand_percent": expected,
            "current_temperature": current_temperature, "target_temperature": target_temperature,
            "backend_kind": backend_kind, "devices": devices, "climate_entity_id": climate_entity_id,
            "sensors_down": _sensors_down(hass, ctrls),
            "house_priority": house_priority, "house_priority_entry_id": house_priority_entry_id,
            "settings": json_safe(settings) if settings else None}


def _reachable(hass, entity_id):
    """False only when the device's own entity is missing or unavailable."""
    state = hass.states.get(entity_id) if entity_id else None
    return state is not None and state.state != "unavailable"


def _device_rows(hass, ctrl):
    """The device(s) of one controller, for fase 4's per-apparaat kaart (dev-paneel).

    A cv_zone controller is one Controller but can cover several physical valves
    (ctrl.zone_entities, e.g. two thermostat valves in one room) - vcc-panel.js's
    _sceneSvg already draws one radiator icon per valve for exactly this reason
    (see valveName there). Yield one row per valve instead of one row for the whole
    zone, so each valve gets its own card instead of being silently collapsed into
    one; every other backend_kind yields exactly its own single row, as before.
    """
    backend_kind = getattr(ctrl, "backend_kind", "stage")
    values = getattr(ctrl, "values", None) or {}
    base = {
        "backend_kind": backend_kind,
        # Keuze 1 (2026-12-26): "off" = dit apparaat verwarmt niet; de kaart waarschuwt daarvoor.
        "mode": getattr(ctrl, "mode", None),
        # Keuze 3, stap 1: geleerd verbruik van een elektrische kachel (watts, steps, reliable), alleen ter info.
        "learned_power": json_safe(getattr(ctrl, "learned_power", None)) if backend_kind == "electric_setpoint" else None,
        "floor_heating": bool(getattr(ctrl, "floor_heating", False)),
        "output_percent": json_safe(getattr(ctrl, "output_percent", None)),
        # Stap G: the same two entities vcc-panel.js's own chartSeries(data, heater) reads
        # out of history/history_during_period (heater.source, heater.climate) - so the
        # dev-paneel's history fetch and the later full zoom/pan chart can share one data
        # path instead of each growing their own.
        "source": getattr(ctrl, "source", None),
        "climate_entity_id": virtual_entity_id(hass, ctrl),
        **_gas_share(hass, ctrl, backend_kind),
        "room_priority": json_safe(values.get("room_priority")),
        # V27: this device's own target, and whether it was set by hand on the device itself
        # (then it differs from the room's; the ring draws its own dot for it).
        "target": json_safe(getattr(ctrl, "target", None)),
        "deviating": bool(getattr(ctrl, "deviating", False)),
        # Stage only (Eurom-achtig): the fan stage it is actually running, and the
        # configured power of each stage (same numbers _powerBars draws in vcc-panel.js).
        "actual_power": getattr(ctrl, "actual_power", None) if backend_kind == "stage" else None,
        "power_low": json_safe(values.get("power_low")) if backend_kind == "stage" else None,
        "power_medium": json_safe(values.get("power_medium")) if backend_kind == "stage" else None,
        # V34 (bouwplan, 23-12): this heater's own power on High in Watt, for the Huis-kaart
        # "Elektrische verwarming" (kachels aan, vermogen nu, totaal). 0 or unset is None, which
        # the panel shows as unknown; VCC never estimates a Watt figure for it.
        "power_high_watts": (json_safe(values.get("power_high_watts")) or None) if backend_kind in ("stage", "electric_setpoint") else None,
        # Setpoint/cv_zone only: the boost ceiling the target may be raised by, for the
        # boost-schaal (see Controller.output_percent and ._anticipation_boost).
        "anticipation_max": json_safe(values.get("anticipation_max")) if backend_kind != "stage" else None,
        # Setpoint/cv_zone only: is this device actually calling for heat right now
        # (ctrl.physical.state == "heat") - output_percent is boost-margin usage, not
        # this, so the dev UI's per-room CV flame/ring needs its own, correct signal
        # (twelfth round: a room with only an Eurom was wrongly shown with the red CV
        # flame because it reused room.demand_percent, which exists regardless of
        # backend_kind). Already computed for the room-scene via _heating_on(ctrl);
        # just exposed here too.
        "heating_on": _heating_on(ctrl),
        # Geschat verbruik vandaag (buffer V10): een schatting uit de aan-tijd x het vermogen, nooit gemeten.
        # Wh vandaag, uren gemeten, en of dat lang genoeg is om als betrouwbaar te tonen.
        "energy_wh_today": round(ctrl.energy.wh_today) if getattr(ctrl, "energy", None) else None,
        "energy_hours": round(ctrl.energy.observed_seconds / 3600.0, 1) if getattr(ctrl, "energy", None) else None,
        "energy_reliable": bool(ctrl.energy.reliable) if getattr(ctrl, "energy", None) else False,
        # Stap 6b: why the power limit holds this heater lower (house connection or room
        # group full), or None - shown on the heater card and in the electric heating tab.
        "power_limit": json_safe(getattr(ctrl, "power_limit", None)) if backend_kind == "stage" else None,
        "limit_off": backend_kind != "stage" and getattr(ctrl, "reason", None) == "Off for the power limit",
        # Load balancing (2026-12-24): hoeveel W deze kachel nu mag gebruiken (na prioriteit en de grens).
        "allowance_watts": json_safe(getattr(ctrl, "allowance_watts", None)) if backend_kind == "stage" else None,
    }
    zone_entities = list(ctrl.zone_entities) if backend_kind == "cv_zone" and getattr(ctrl, "zone_entities", None) else None
    # So the dev UI can fetch this device's full panel/state (sensors, warnings, Regelpad)
    # - several device rows can share one entry_id when a cv_zone has multiple valves.
    if not zone_entities:
        return [{"key": ctrl.entry.entry_id, "entry_id": ctrl.entry.entry_id, "name": display_name(hass, ctrl), "zone_count": None,
                 "available": _reachable(hass, getattr(ctrl, "source", None)), **base}]
    # One gas share per regulator: split it over its valves, or every sum counts it once per valve.
    for key in ("gas_today_m3", "gas_rate_m3h"):
        if base.get(key) is not None:
            base[key] = round(base[key] / len(zone_entities), 3)
    return [
        {"key": f"{ctrl.entry.entry_id}:{entity_id}", "entry_id": ctrl.entry.entry_id,
         "name": friendly_name(hass, entity_id) or ctrl.name,
         "zone_count": len(zone_entities), "available": _reachable(hass, entity_id), **base,
         "heating_on": ctrl.entity_shows_heating(entity_id)}  # each valve its own
        for entity_id in zone_entities
    ]


def friendly_name(hass, entity_id):
    state = hass.states.get(entity_id) if entity_id else None
    return state.attributes.get("friendly_name") if state else None


def display_name(hass, ctrl):
    """De naam die de app toont: de friendly name van de VCC-entiteit in Home Assistant.

    De titel van de config entry is alleen een terugval: een kopie die bij het aanmaken is vastgelegd,
    en die volgt een latere naamswijziging in Home Assistant niet.
    """
    entity_id = virtual_entity_id(hass, ctrl)
    return (friendly_name(hass, entity_id) if entity_id else None) or ctrl.name


def heater_list(hass):
    """All configured heaters, for the heater picker."""
    out = []
    for entry_id, ctrl in hass.data.get(DOMAIN, {}).items():
        if not hasattr(ctrl, "source"):
            continue
        climate = virtual_entity_id(hass, ctrl)
        out.append({"entry_id": entry_id, "name": display_name(hass, ctrl), "source": ctrl.source,
                    "source_name": friendly_name(hass, ctrl.source), "climate": climate,
                    "climate_name": friendly_name(hass, climate), "devices": device_ids(hass, ctrl),
                    "area_id": room_area(hass, ctrl)})
    return sorted(out, key=lambda h: str(h["name"]).lower())


def _gas_share(hass, ctrl, backend_kind):
    """A CV device's estimated part of the heating gas (House.gas_share); empty for the rest."""
    house = hass.data.get(f"{DOMAIN}_house")
    if house is None or backend_kind not in ("cv_zone", "setpoint"):
        return {}
    today, rate = house.gas_share(hass, ctrl.source)
    return {"gas_today_m3": today, "gas_rate_m3h": rate}


def _heating_on(ctrl):
    """Heat/Off for a setpoint or cv_zone backend's room picture (no fan stage)."""
    if getattr(ctrl, "backend_kind", "stage") == "stage" or not ctrl.available:
        return None
    if ctrl.backend_kind == "electric_setpoint":
        return ctrl.output_percent > 0  # its relay, not just the Heat mode
    zones = ctrl.zone_entities if ctrl.backend_kind == "cv_zone" else [ctrl.source]
    return any(ctrl.entity_shows_heating(entity_id) for entity_id in zones)


def panel_state(hass, ctrl):
    """Everything the Overzicht tab needs for one heater."""
    advice = getattr(ctrl, "advice", None)
    feedback = getattr(ctrl, "feedback", None)
    measurement = getattr(ctrl, "measurement", None)
    learner = getattr(ctrl, "learner", None)
    return {
        "schema": PANEL_SCHEMA,
        "updated": dt_util.utcnow().isoformat(),
        "entry_id": ctrl.entry.entry_id,
        "name": display_name(hass, ctrl),
        "source": ctrl.source,
        "climate": virtual_entity_id(hass, ctrl),
        "available": bool(ctrl.available),
        # Which picture the room scene draws for this heater: a fan-mode
        # Eurom tower, a wall thermostat (setpoint) or one or more radiator
        # valves (cv_zone). See docs/dashboard-richtlijnen.md §5.
        "backend_kind": getattr(ctrl, "backend_kind", "stage"),
        "zone_count": len(ctrl.zone_entities) if getattr(ctrl, "zone_entities", None) else 1,
        # So the room scene can label each valve with its own name instead of
        # the shared zone name (see vcc-panel.js's _sceneSvg: without this,
        # every valve in a cv_zone looked identical in the house picture).
        "zone_entities": list(ctrl.zone_entities) if getattr(ctrl, "zone_entities", None) else None,
        "heating_on": _heating_on(ctrl),
        "mode": ctrl.mode,
        "operating_mode": ctrl.operating_mode,
        "manual_power": ctrl.fan,
        "target": json_safe(ctrl.target),
        # V27: set by hand on the device itself, for this device only; the room's own target.
        "deviating": bool(getattr(ctrl, "deviating", False)),
        "room_target": json_safe(ctrl.room.target if getattr(ctrl, "room", None) is not None else None),
        "eurom_reading": json_safe(ctrl.current),
        "delta": json_safe(ctrl.delta),
        "commanded": ctrl.commanded,
        "pending": ctrl.pending,
        "actual_power": ctrl.actual_power,
        "remaining": ctrl.remaining,
        "status": ctrl.status,
        "reason": ctrl.reason,
        "last_action": ctrl.last_action,
        "band": None if advice is None else {
            "stage": advice.stage, "percent": advice.percent, "explanation": advice.explanation},
        "feedback": None if feedback is None else {
            "status": getattr(feedback, "status", None),
            "last_source": getattr(feedback, "last_source", None)},
        # This device's settings plus its room's numbers (room_settings.py), read here for the
        # panel; the room's are kept by the room, not by the device.
        "values": json_safe({**ctrl.values, **{k: ctrl.room_settings.get(k) for k in ROOM_NUMBERS}}
                            if hasattr(ctrl, "room_settings") else dict(ctrl.values)),
        # Phase D and C (optional until those land).
        "decision": json_safe(getattr(ctrl, "decision", None)),
        # What this device itself is asked for: less than the room asks when a sibling with priority delivers.
        "allocated_demand": json_safe(getattr(ctrl, "allocated_demand_percent", None)),
        "measurement": _optional(measurement, "room_temperature", "room_source", "lead",
                                 "outdoor_temperature", "group_result", "lead_learned", "lead_reason", "warnings"),
        # The room sensors of this heater with their weight and correction, for the room picture.
        "room_sensors": [{"entity_id": g.entity_id, "include": g.include, "weight": g.weight, "correction": g.correction}
                         for g in getattr(measurement, "group", None) or []],
        "outdoor_entity": getattr(measurement, "weather", None) or getattr(measurement, "outdoor_sensor", None),
        "powers": json_safe(getattr(ctrl, "powers", None)),
        "outdoor": _optional(getattr(measurement, "outdoor", None), "source", "age"),
        "learner": _optional(learner, "samples", "last_reason", "skipped", "sums"),
        "learning_active": json_safe(getattr(ctrl, "learning_active", None)),
        "keep_learning": json_safe(getattr(ctrl, "keep_learning", True)),
    }


def rooms_payload(hass):
    """The rooms as the panel shows them (panel/rooms and panel/rooms/subscribe)."""
    return {"rooms": rooms_overview(hass), "version": hass.data.get(f"{DOMAIN}_version")}


PUSH_EVERY_SECONDS = 1.0


def paced(hass, send, seconds=PUSH_EVERY_SECONDS):
    """(push, stop) around a full-payload push: the first change goes out at once, further changes within
    PUSH_EVERY_SECONDS are folded into one. With many heaters every decision pushed the whole rooms list;
    the messages piled up until Home Assistant dropped the browser ("unable to keep up", 28 Dec)."""
    waiting = {"cancel": None, "again": False}

    @callback
    def push():
        if waiting["cancel"] is not None:
            waiting["again"] = True
            return
        send()
        waiting["cancel"] = async_call_later(hass, seconds, HassJob(after, cancel_on_shutdown=True))

    @callback
    def after(_now):
        waiting["cancel"] = None
        if waiting["again"]:
            waiting["again"] = False
            push()

    @callback
    def stop():
        if waiting["cancel"] is not None:
            waiting["cancel"]()
        waiting.update(cancel=None, again=False)

    return push, stop


def notify_rooms(hass):
    """Tell every panel that subscribes to the rooms (panel/rooms/subscribe) that something changed."""
    for listener in list(hass.data.get(f"{DOMAIN}_rooms_listeners", [])):
        listener()
