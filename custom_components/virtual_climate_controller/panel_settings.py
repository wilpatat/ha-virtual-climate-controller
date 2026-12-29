"""Settings for the sidebar panel: read for everyone, change for admins.

Numbers go through ctrl.set_value with the limits of number.SPECS. The room's own
settings (room_settings.py: intervention factor, strategy, Keep learning, House priority,
room power limit, room sensors) are kept by the room: panel/set_room_setting changes them
there, and the older per-device commands (set_value, set_options, ...) reach the same one
place through the device. Every change is noted in the Regelpad.
"""
from __future__ import annotations

from datetime import timedelta

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import callback
from homeassistant.helpers import area_registry as ar, device_registry as dr
from homeassistant.helpers.event import async_track_state_change_event, async_track_time_interval

from . import health_check
from . import room_settings as rs
from .backup import export_backup, export_system, import_backup, import_system
from .house import async_get_house
from .house import BOILER_FIELDS
from .sensor_check import sensor_used_elsewhere
from .const import CONF_FLOOR_HEATING, CONF_ROOM_SENSORS, DOMAIN
from .controller import OPERATING_MODES
from .core.weather import WIND_FREE_MS, WIND_K
from .number import DESCRIPTIONS, SPECS
from . import panel_ws
from .panel_data import paced, vcc_device

WS_SETTINGS = f"{DOMAIN}/panel/settings"
WS_HOUSE = f"{DOMAIN}/panel/house"
WS_HOUSE_SUBSCRIBE = f"{DOMAIN}/panel/house/subscribe"
WS_SET_HOUSE = f"{DOMAIN}/panel/set_house"
WS_SET_VALUE = f"{DOMAIN}/panel/set_value"
WS_SET_MODE = f"{DOMAIN}/panel/set_operating_mode"
WS_SET_OPTIONS = f"{DOMAIN}/panel/set_options"
WS_SET_ROOM_SETTING = f"{DOMAIN}/panel/set_room_setting"
WS_HEALTH = f"{DOMAIN}/panel/health_check"
WS_RESET_LEARNING = f"{DOMAIN}/panel/reset_learning"
WS_RESET_CALIBRATION = f"{DOMAIN}/panel/reset_calibration"
WS_KEEP_LEARNING = f"{DOMAIN}/panel/set_keep_learning"
WS_SET_AREA = f"{DOMAIN}/panel/set_area"
WS_SET_FLOOR_HEATING = f"{DOMAIN}/panel/set_floor_heating"
WS_HEALTH_SUB = f"{DOMAIN}/panel/health/subscribe"
# De gezondheidscheck: bij een wijziging meteen (hooguit een keer per HEALTH_PACE seconden) en in elk geval
# elke HEALTH_EVERY seconden, voor wat alleen met de tijd verandert (een meter die stil valt).
HEALTH_EVERY_SECONDS = 30
HEALTH_PACE_SECONDS = 2.0
WS_EXPORT = f"{DOMAIN}/panel/export_settings"
WS_IMPORT = f"{DOMAIN}/panel/import_settings"
WS_EXPORT_SYSTEM = f"{DOMAIN}/panel/export_system"
WS_IMPORT_SYSTEM = f"{DOMAIN}/panel/import_system"


@callback
@websocket_api.websocket_command({vol.Required("type"): WS_HEALTH})
@websocket_api.async_response
async def ws_health(hass, connection, msg):
    """The gezondheidscheck: read-only, what the setup still needs and where to set it."""
    connection.send_result(msg["id"], health_check.payload(await health_check.collect(hass)))


@callback
@websocket_api.websocket_command({vol.Required("type"): WS_HEALTH_SUB})
@websocket_api.async_response
async def ws_health_subscribe(hass, connection, msg):
    """The health check at once, then as soon as it changes and every HEALTH_EVERY_SECONDS."""
    house = await async_get_house(hass)
    state = {"signature": None, "watched": set(), "unwatch": None, "closed": False, "force": True}

    async def _check():
        force, state["force"] = state["force"], False
        data = await health_check.collect(hass)
        if state["closed"]:
            return
        watched = health_check.watched_entities(hass, data)
        if watched != state["watched"]:
            if state["unwatch"]:
                state["unwatch"]()
            state["watched"] = watched
            state["unwatch"] = async_track_state_change_event(hass, list(watched), _on_state) if watched else None
        out = health_check.payload(data)
        signature = health_check.signature(out)
        if force or signature != state["signature"]:
            state["signature"] = signature
            connection.send_message(websocket_api.event_message(msg["id"], out))

    @callback
    def _run():
        hass.async_create_task(_check())

    push, stop = paced(hass, _run, HEALTH_PACE_SECONDS)

    @callback
    def _on_state(event):
        push()

    @callback
    def _on_interval(now):
        state["force"] = True
        push()

    listeners = hass.data.setdefault(f"{DOMAIN}_rooms_listeners", [])
    listeners.append(push)
    remove_house = house.add_house_listener(hass, push)
    cancel_interval = async_track_time_interval(
        hass, _on_interval, timedelta(seconds=HEALTH_EVERY_SECONDS), cancel_on_shutdown=True)

    @callback
    def _unsubscribe():
        state["closed"] = True
        stop()
        cancel_interval()
        remove_house()
        if push in listeners:
            listeners.remove(push)
        if state["unwatch"]:
            state["unwatch"]()

    connection.subscriptions[msg["id"]] = _unsubscribe
    connection.send_result(msg["id"])
    push()


def async_register(hass):
    for handler in (ws_settings, ws_set_value, ws_set_mode, ws_set_options, ws_reset_learning, ws_reset_calibration,
                     ws_keep_learning, ws_set_area, ws_export_settings, ws_import_settings, ws_house, ws_house_subscribe, ws_set_house,
                     ws_export_system, ws_import_system, ws_set_room_setting, ws_health, ws_health_subscribe,
                    ws_set_floor_heating):
        websocket_api.async_register_command(hass, handler)


def settings_state(ctrl):
    room = ctrl.room
    return {
        "specs": [{"key": key, "name": name, "min": low, "max": high, "step": step, "unit": unit,
                   "description": DESCRIPTIONS.get(key, ""), "value": ctrl.setting(key),
                   "room": key in rs.ROOM_NUMBERS}
                  for key, (name, low, high, step, unit) in SPECS.items()],
        "operating_mode": ctrl.operating_mode,
        "operating_modes": list(OPERATING_MODES),
        "room_sensors": rs.clone(ctrl.room_settings.get(CONF_ROOM_SENSORS) or []),
        # Where the room settings are kept: the area's room, or this device (a room of one).
        "room": {"area_id": room.area_id if room is not None else None,
                 "entry_ids": [m.entry.entry_id for m in room.members] if room is not None else [ctrl.entry.entry_id],
                 "settings": rs.clone(ctrl.room_settings)},
    }


def _user(connection):
    return connection.user.name if connection.user else None


@websocket_api.websocket_command({vol.Required("type"): WS_SETTINGS, vol.Required("entry_id"): str})
@callback
def ws_settings(hass, connection, msg):
    ctrl = panel_ws._controller(hass, connection, msg)
    if ctrl is not None:
        connection.send_result(msg["id"], settings_state(ctrl))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): WS_SET_VALUE, vol.Required("entry_id"): str,
                                  vol.Required("key"): str, vol.Required("value"): vol.Coerce(float)})
@websocket_api.async_response
async def ws_set_value(hass, connection, msg):
    ctrl = panel_ws._controller(hass, connection, msg)
    if ctrl is None:
        return
    key, value = msg["key"], msg["value"]
    if key not in SPECS:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, f"Unknown setting {key}")
        return
    name, low, high, _step, unit = SPECS[key]
    if not low <= value <= high:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, f"{name} must be between {low} and {high} {unit}")
        return
    old = ctrl.setting(key)
    try:
        await ctrl.set_value(key, value)
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return
    panel_ws.decision_log(hass, ctrl).note(f"{name}: {old} → {value} {unit}".strip(), _user(connection))
    connection.send_result(msg["id"], settings_state(ctrl))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): WS_SET_MODE, vol.Required("entry_id"): str,
                                  vol.Required("operating_mode"): vol.In(OPERATING_MODES)})
@websocket_api.async_response
async def ws_set_mode(hass, connection, msg):
    ctrl = panel_ws._controller(hass, connection, msg)
    if ctrl is None:
        return
    old = ctrl.operating_mode
    await ctrl.set_operating_mode(msg["operating_mode"])
    panel_ws.decision_log(hass, ctrl).note(f"Werkwijze: {old} → {msg['operating_mode']}", _user(connection))
    connection.send_result(msg["id"], settings_state(ctrl))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): WS_KEEP_LEARNING, vol.Required("entry_id"): str,
                                  vol.Required("on"): bool})
@websocket_api.async_response
async def ws_keep_learning(hass, connection, msg):
    ctrl = panel_ws._controller(hass, connection, msg)
    if ctrl is None:
        return
    await ctrl.set_keep_learning(msg["on"])
    panel_ws.decision_log(hass, ctrl).note("Doorleren aan" if msg["on"] else "Doorleren uit: geleerde waarden bevroren", _user(connection))
    connection.send_result(msg["id"], {"keep_learning": ctrl.keep_learning})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): WS_SET_AREA, vol.Required("entry_id"): str,
                                  vol.Required("area_id"): vol.Any(str, None)})
@callback
def ws_set_area(hass, connection, msg):
    """Put the heater in a room: the Home Assistant area of its VCC device, as under Devices."""
    ctrl = panel_ws._controller(hass, connection, msg)
    if ctrl is None:
        return
    area_id = msg["area_id"] or None
    area = ar.async_get(hass).async_get_area(area_id) if area_id else None
    if area_id and area is None:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Area not found")
        return
    device = vcc_device(hass, ctrl)
    if device is None:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "VCC device not found")
        return
    dr.async_get(hass).async_update_device(device.id, area_id=area_id)
    panel_ws.decision_log(hass, ctrl).note(f"Ruimte: {area.name if area else 'geen'}", _user(connection))
    connection.send_result(msg["id"], {"area_id": area_id})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): WS_SET_FLOOR_HEATING, vol.Required("entry_id"): str,
                                  vol.Required("floor_heating"): bool})
@callback
def ws_set_floor_heating(hass, connection, msg):
    """BEWAARD VOOR LATER, NIET OPRUIMEN. Vloerverwarming: alleen een eigenschap voor de tekening (het icoon).
    Geen effect op de regeling of het vermogen (zie const.CONF_FLOOR_HEATING)."""
    ctrl = panel_ws._controller(hass, connection, msg)
    if ctrl is None:
        return
    entry = hass.config_entries.async_get_entry(msg["entry_id"])
    if entry is None:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Entry not found")
        return
    value = bool(msg["floor_heating"])
    hass.config_entries.async_update_entry(entry, data={**entry.data, CONF_FLOOR_HEATING: value})
    ctrl.floor_heating = value
    panel_ws.decision_log(hass, ctrl).note(f"Vloerverwarming: {'ja' if value else 'nee'}", _user(connection))
    connection.send_result(msg["id"], {"floor_heating": value})


SENSOR = vol.Schema({
    vol.Required("entity_id"): vol.All(str, vol.Match(r"^sensor\.[a-z0-9_]+$")),
    vol.Optional("include", default=True): bool,
    vol.Optional("weight", default=1.0): vol.All(vol.Coerce(float), vol.Range(min=0, max=10)),
    vol.Optional("correction", default=0.0): vol.All(vol.Coerce(float), vol.Range(min=-10, max=10)),
})


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): WS_SET_OPTIONS, vol.Required("entry_id"): str,
    vol.Optional("room_sensors"): [SENSOR],
})
@websocket_api.async_response
async def ws_set_options(hass, connection, msg):
    ctrl = panel_ws._controller(hass, connection, msg)
    if ctrl is None:
        return
    if "room_sensors" in msg:
        if not await _set_room_sensors(hass, connection, msg, ctrl, msg["room_sensors"]):
            return
    connection.send_result(msg["id"], settings_state(ctrl))


async def _set_room_sensors(hass, connection, msg, ctrl, sensors) -> bool:
    """The room's sensors, checked (no doubles, not another room's) and kept by the room."""
    ids = [s["entity_id"] for s in sensors]
    if len(ids) != len(set(ids)):
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, "A sensor is listed twice")
        return False
    shared = sensor_used_elsewhere(hass, ctrl.entry.entry_id, ids)
    if shared:
        entity_id, heater = next(iter(shared.items()))
        connection.send_error(msg["id"], "sensor_shared", f"{entity_id} is already used by {heater}")
        return False
    if await ctrl.set_room_setting(CONF_ROOM_SENSORS, [dict(s) for s in sensors]):
        panel_ws.decision_log(hass, ctrl).note("Gewijzigd: kamersensoren van de ruimte", _user(connection))
    return True


def _room_controller(hass, connection, msg):
    """A device of the room the message names: by area_id (any member of that room, so it
    also works while one member reloads), else by entry_id (that device's room)."""
    if msg.get("area_id"):
        ctrl = next((c for c in hass.data.get(DOMAIN, {}).values()
                     if getattr(c, "room", None) is not None and c.room.area_id == msg["area_id"]), None)
        if ctrl is None:
            connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Room not found")
        return ctrl
    if msg.get("entry_id"):
        return panel_ws._controller(hass, connection, msg)
    connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, "Give area_id or entry_id")
    return None


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): WS_SET_ROOM_SETTING,
    vol.Optional("area_id"): str, vol.Optional("entry_id"): str,
    vol.Required("key"): vol.In(rs.ROOM_KEYS), vol.Required("value"): object,
})
@websocket_api.async_response
async def ws_set_room_setting(hass, connection, msg):
    """One setting of a room (room_settings.py), kept once by the room (bouwplan V24/V25)."""
    ctrl = _room_controller(hass, connection, msg)
    if ctrl is None:
        return
    key, value = msg["key"], msg["value"]
    if key == CONF_ROOM_SENSORS:
        try:
            sensors = vol.Schema([SENSOR])(value)
        except vol.Invalid as err:
            connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
            return
        if not await _set_room_sensors(hass, connection, msg, ctrl, sensors):
            return
        connection.send_result(msg["id"], settings_state(ctrl))
        return
    old = ctrl.room_settings.get(key)
    try:
        changed = await ctrl.set_room_setting(key, value)
    except (TypeError, ValueError) as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return
    if changed:
        new = ctrl.room_settings.get(key)
        for member in (ctrl.room.members if ctrl.room is not None else [ctrl]):
            panel_ws.decision_log(hass, member).note(
                f"Ruimte, {rs.LABELS[key]}: {rs.text(key, old)} → {rs.text(key, new)}", _user(connection))
    connection.send_result(msg["id"], settings_state(ctrl))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): WS_RESET_LEARNING, vol.Required("entry_id"): str})
@websocket_api.async_response
async def ws_reset_learning(hass, connection, msg):
    ctrl = panel_ws._controller(hass, connection, msg)
    if ctrl is None:
        return
    reset = getattr(ctrl, "reset_learning", None)
    if reset is None:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_SUPPORTED, "This version has no learning controller")
        return
    await reset()
    panel_ws.decision_log(hass, ctrl).note("Geleerde waarden gewist", _user(connection))
    connection.send_result(msg["id"], {"reset": True})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): WS_RESET_CALIBRATION, vol.Required("entry_id"): str})
@websocket_api.async_response
async def ws_reset_calibration(hass, connection, msg):
    """Wipe what was measured about reads too warm per stage; the settings count again."""
    ctrl = panel_ws._controller(hass, connection, msg)
    if ctrl is None:
        return
    reset = getattr(ctrl, "reset_calibration", None)
    if reset is None:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_SUPPORTED, "This version has no calibration")
        return
    await reset()
    panel_ws.decision_log(hass, ctrl).note("Kalibratie te warm gemeten gewist", _user(connection))
    connection.send_result(msg["id"], {"reset": True})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): WS_EXPORT, vol.Required("entry_id"): str})
@callback
def ws_export_settings(hass, connection, msg):
    ctrl = panel_ws._controller(hass, connection, msg)
    if ctrl is not None:
        connection.send_result(msg["id"], {"backup": export_backup(ctrl)})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): WS_IMPORT, vol.Required("entry_id"): str,
                                  vol.Required("backup"): dict, vol.Optional("room", default=True): bool})
@websocket_api.async_response
async def ws_import_settings(hass, connection, msg):
    """room: the backup's room settings become the room's too (default). False keeps the
    room as it is - the panel asks when the device shares its room with others."""
    ctrl = panel_ws._controller(hass, connection, msg)
    if ctrl is None:
        return
    try:
        await import_backup(hass, ctrl, msg["backup"], room=msg["room"])
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return
    # import_backup may have reloaded the entry synchronously (no options
    # change): look the controller up again rather than note() a stale one.
    # A plain lookup, not panel_ws._controller(): with an options change the
    # reload is still running, and _controller() would then send "Heater not
    # found" to the client for a restore that worked.
    ctrl = hass.data.get(DOMAIN, {}).get(msg["entry_id"]) or ctrl
    panel_ws.decision_log(hass, ctrl).note("Instellingen en geleerde waarden herladen uit backup", _user(connection))
    connection.send_result(msg["id"], {"restored": True})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): WS_EXPORT_SYSTEM})
@websocket_api.async_response
async def ws_export_system(hass, connection, msg):
    connection.send_result(msg["id"], {"backup": await export_system(hass)})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): WS_IMPORT_SYSTEM, vol.Required("backup"): dict})
@websocket_api.async_response
async def ws_import_system(hass, connection, msg):
    try:
        result = await import_system(hass, msg["backup"])
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return
    for ctrl in hass.data.get(DOMAIN, {}).values():
        if (ctrl.name in result["restored"]) or (ctrl.source in result["restored"]):
            panel_ws.decision_log(hass, ctrl).note("Instellingen en geleerde waarden herladen uit systeembackup", _user(connection))
    connection.send_result(msg["id"], result)


def house_payload(hass, house):
    """The house as the panel shows it (panel/house and panel/house/subscribe)."""
    return {
        "outdoor_weather": house.outdoor_weather, "outdoor_sensor": house.outdoor_sensor,
        "wind_k": WIND_K, "wind_free_ms": WIND_FREE_MS,
        "max_power_watts": house.max_power_watts,
        "reserve_watts": house.reserve_watts,
        "hidden_phases": list(house.hidden_phases),
        "gas_max_m3h": house.gas_max_m3h,
        "gas_other_appliances": house.gas_other_appliances,
        "gas_per_liter_hot_water": house.gas_per_liter_hot_water,
        "gas_kwh_per_m3": house.gas_kwh_per_m3,
        "radiators_no_valve": {k: list(v) for k, v in house.radiators_no_valve.items()},
        "radiator_sensors": dict(house.radiator_sensors),
        "p1_power_sensor": house.p1_power_sensor, "gas_sensor": house.gas_sensor,
        "hot_water_flow_sensor": house.hot_water_flow_sensor,
        "water_meter_sensor": house.water_meter_sensor,
        "boiler": dict(house.boiler),
        "sat_climate": house.sat_climate,
        "supply_temp_sensor": house.supply_temp_sensor, "return_temp_sensor": house.return_temp_sensor,
        "energy_snapshot": house.energy_snapshot(hass),
    }


@websocket_api.websocket_command({vol.Required("type"): WS_HOUSE_SUBSCRIBE})
@websocket_api.async_response
async def ws_house_subscribe(hass, connection, msg):
    """Stap 3: the house payload at once, then on every change of its readings or settings."""
    house = await async_get_house(hass)

    @callback
    def _send_now():
        connection.send_message(websocket_api.event_message(msg["id"], house_payload(hass, house)))

    _send, _stop = paced(hass, _send_now)
    remove = house.add_house_listener(hass, _send)

    @callback
    def _unsubscribe():
        _stop()
        remove()

    connection.subscriptions[msg["id"]] = _unsubscribe
    connection.send_result(msg["id"])
    _send()


@websocket_api.websocket_command({vol.Required("type"): WS_HOUSE})
@websocket_api.async_response
async def ws_house(hass, connection, msg):
    """Fase 4d: the house's own outdoor fallback, used by any device that sets none itself.
    Plus the huis-energie sensors (2026-12-21, UI-koppeling van wat sinds "Huis-energie
    stap 1-2" al in House/energy_snapshot() bestaat) and a live energy_snapshot() so the
    Huis-netwerk-tekening kan tonen wat echt gemeten wordt, in plaats van te verzinnen."""
    house = await async_get_house(hass)
    connection.send_result(msg["id"], house_payload(hass, house))


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): WS_SET_HOUSE,
    vol.Optional("outdoor_weather"): vol.Any(None, vol.All(str, vol.Match(r"^(weather\.[a-z0-9_]+)?$"))),
    vol.Optional("outdoor_sensor"): vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$"))),
    # Huis-energie stap 3 (zie Beslissing 10): None (leeg) blijft "geen begrenzing" -
    # nooit een geraden ampere-/wattagewaarde, zie house.py.
    vol.Optional("max_power_watts"): vol.Any(None, vol.All(vol.Coerce(float), vol.Range(min=0, max=100000))),
    vol.Optional("reserve_watts"): vol.Any(None, vol.All(vol.Coerce(float), vol.Range(min=0, max=100000))),
    vol.Optional("gas_max_m3h"): vol.Any(None, vol.All(vol.Coerce(float), vol.Range(min=0, max=20))),
    vol.Optional("gas_other_appliances"): vol.Any(None, bool),
    # m3 gas per liter hot water, for the split of the gas meter; empty or 0 turns the split off.
    vol.Optional("gas_per_liter_hot_water"): vol.Any(None, vol.All(vol.Coerce(float), vol.Range(min=0, max=0.1))),
    vol.Optional("gas_kwh_per_m3"): vol.Any(None, vol.All(vol.Coerce(float), vol.Range(min=5, max=30))),
    vol.Optional("hidden_phases"): vol.Any(None, [vol.In([1, 2, 3])]),
    vol.Optional("p1_power_sensor"): vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$"))),
    vol.Optional("gas_sensor"): vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$"))),
    vol.Optional("hot_water_flow_sensor"): vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$"))),
    vol.Optional("water_meter_sensor"): vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$"))),
    # Bouwplan stap 4: een of meer ketelvelden tegelijk; leeg/None wist dat veld.
    vol.Optional("sat_climate"): vol.Any(None, vol.All(str, vol.Match(r"^(climate\.[a-z0-9_]+)?$"))),
    vol.Optional("boiler"): {vol.In(BOILER_FIELDS): vol.Any(None, vol.All(str, vol.Match(r"^((binary_)?sensor\.[a-z0-9_]+)?$")))},
    vol.Optional("supply_temp_sensor"): vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$"))),
    vol.Optional("return_temp_sensor"): vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$"))),
    # Radiatoren zonder kraan per HA-ruimte (area_id -> lijst van namen); lege lijst haalt de ruimte weg.
    vol.Optional("radiators_no_valve"): {str: list},
    # Kamersensor van een ruimte met alleen radiatoren zonder kraan; leeg/None haalt hem weg.
    vol.Optional("radiator_sensors"): {str: vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$")))},
})
@websocket_api.async_response
async def ws_set_house(hass, connection, msg):
    house = await async_get_house(hass)
    if "radiators_no_valve" in msg:
        try:
            new_radiators = {area: rs.radiator_names(names) for area, names in msg["radiators_no_valve"].items()}
        except ValueError as err:
            connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
            return
        for area, names in new_radiators.items():
            if names:
                house.radiators_no_valve[area] = names
            else:
                house.radiators_no_valve.pop(area, None)
    for area, entity_id in (msg.get("radiator_sensors") or {}).items():
        if entity_id:
            house.radiator_sensors[area] = entity_id
        else:
            house.radiator_sensors.pop(area, None)
    if "outdoor_weather" in msg:
        house.outdoor_weather = msg["outdoor_weather"] or None
    if "outdoor_sensor" in msg:
        house.outdoor_sensor = msg["outdoor_sensor"] or None
    if "max_power_watts" in msg:
        house.max_power_watts = msg["max_power_watts"]
    if "reserve_watts" in msg:
        house.reserve_watts = msg["reserve_watts"]
    if "hidden_phases" in msg:
        house.hidden_phases = sorted(set(msg["hidden_phases"] or []))
    if "gas_max_m3h" in msg:
        house.gas_max_m3h = msg["gas_max_m3h"]
    if "gas_per_liter_hot_water" in msg:
        house.gas_per_liter_hot_water = msg["gas_per_liter_hot_water"] or None
    if "gas_kwh_per_m3" in msg:
        house.gas_kwh_per_m3 = msg["gas_kwh_per_m3"]
    if "gas_other_appliances" in msg:
        house.gas_other_appliances = bool(msg["gas_other_appliances"])
    for key in ("p1_power_sensor", "gas_sensor", "hot_water_flow_sensor", "water_meter_sensor",
                "supply_temp_sensor", "return_temp_sensor", "sat_climate"):
        if key in msg:
            setattr(house, key, msg[key] or None)
    for key, value in (msg.get("boiler") or {}).items():
        if value:
            house.boiler[key] = value
        else:
            house.boiler.pop(key, None)
    await house.save(hass)
    house.rewatch_house(hass)  # de gekoppelde sensoren kunnen veranderd zijn
    house.notify_house()
    changed = set(msg) - {"id", "type"}
    if changed and changed <= {"radiators_no_valve", "radiator_sensors", "hidden_phases"}:
        pass  # alleen weergave: geen apparaat leest dit, dus niets herladen
    elif changed in ({"max_power_watts"}, {"reserve_watts"}, {"max_power_watts", "reserve_watts"},
                     {"gas_max_m3h"}, {"gas_other_appliances"}, {"gas_per_liter_hot_water"}, {"gas_kwh_per_m3"}):
        # Only the power limit: nothing to reload, but every heater checks the
        # new limit at once (a lower limit steps down now, not after a reload
        # and the next measuring round).
        for ctrl in list(hass.data.get(DOMAIN, {}).values()):
            if getattr(ctrl, "_startup_ready", False) and callable(getattr(ctrl, "evaluate", None)):
                hass.async_create_task(ctrl.evaluate())
    else:
        # Every device may read the house's fallback (measuring.py): reload them
        # all, the same way a single device's own options change reloads it.
        for entry_id in list(hass.data.get(DOMAIN, {})):
            await hass.config_entries.async_reload(entry_id)
    connection.send_result(msg["id"], house_payload(hass, house))
