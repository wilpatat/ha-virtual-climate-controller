"""Settings for the sidebar panel: read for everyone, change for admins.

Numbers go through ctrl.set_value with the limits of number.SPECS. Room
sensors and outdoor sources are config entry options, in the same format as
the options flow; changing them reloads the heater, as the options flow does.
Every change is noted in the Regelpad.
"""
from __future__ import annotations

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import callback
from homeassistant.helpers import area_registry as ar, device_registry as dr

from .backup import export_backup, export_system, import_backup, import_system
from .house import async_get_house
from .house import BOILER_FIELDS
from .sensor_check import sensor_used_elsewhere
from .const import CONF_OUTDOOR_SENSOR, CONF_OUTDOOR_WEATHER, CONF_ROOM_SENSORS, DOMAIN
from .controller import OPERATING_MODES
from .number import DESCRIPTIONS, SPECS
from . import panel_ws
from .panel_data import vcc_device

WS_SETTINGS = f"{DOMAIN}/panel/settings"
WS_HOUSE = f"{DOMAIN}/panel/house"
WS_SET_HOUSE = f"{DOMAIN}/panel/set_house"
WS_SET_VALUE = f"{DOMAIN}/panel/set_value"
WS_SET_MODE = f"{DOMAIN}/panel/set_operating_mode"
WS_SET_OPTIONS = f"{DOMAIN}/panel/set_options"
WS_RESET_LEARNING = f"{DOMAIN}/panel/reset_learning"
WS_RESET_CALIBRATION = f"{DOMAIN}/panel/reset_calibration"
WS_KEEP_LEARNING = f"{DOMAIN}/panel/set_keep_learning"
WS_SET_AREA = f"{DOMAIN}/panel/set_area"
WS_EXPORT = f"{DOMAIN}/panel/export_settings"
WS_IMPORT = f"{DOMAIN}/panel/import_settings"
WS_EXPORT_SYSTEM = f"{DOMAIN}/panel/export_system"
WS_IMPORT_SYSTEM = f"{DOMAIN}/panel/import_system"


@callback
def async_register(hass):
    for handler in (ws_settings, ws_set_value, ws_set_mode, ws_set_options, ws_reset_learning, ws_reset_calibration,
                     ws_keep_learning, ws_set_area, ws_export_settings, ws_import_settings, ws_house, ws_set_house,
                     ws_export_system, ws_import_system):
        websocket_api.async_register_command(hass, handler)


def settings_state(ctrl):
    options = ctrl.entry.options
    return {
        "specs": [{"key": key, "name": name, "min": low, "max": high, "step": step, "unit": unit,
                   "description": DESCRIPTIONS.get(key, ""), "value": ctrl.values.get(key)}
                  for key, (name, low, high, step, unit) in SPECS.items()],
        "operating_mode": ctrl.operating_mode,
        "operating_modes": list(OPERATING_MODES),
        "room_sensors": [dict(item) for item in options.get(CONF_ROOM_SENSORS, []) or []],
        "outdoor_weather": options.get(CONF_OUTDOOR_WEATHER),
        "outdoor_sensor": options.get(CONF_OUTDOOR_SENSOR),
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
    old = ctrl.values.get(key)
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
    vol.Optional("outdoor_weather"): vol.Any(None, vol.All(str, vol.Match(r"^(weather\.[a-z0-9_]+)?$"))),
    vol.Optional("outdoor_sensor"): vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$"))),
})
@websocket_api.async_response
async def ws_set_options(hass, connection, msg):
    ctrl = panel_ws._controller(hass, connection, msg)
    if ctrl is None:
        return
    options = dict(ctrl.entry.options)
    changed = []
    if "room_sensors" in msg:
        ids = [s["entity_id"] for s in msg["room_sensors"]]
        if len(ids) != len(set(ids)):
            connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, "A sensor is listed twice")
            return
        shared = sensor_used_elsewhere(hass, ctrl.entry.entry_id, ids)
        if shared:
            entity_id, heater = next(iter(shared.items()))
            connection.send_error(msg["id"], "sensor_shared", f"{entity_id} is already used by {heater}")
            return
        options[CONF_ROOM_SENSORS] = [dict(s) for s in msg["room_sensors"]]
        changed.append("kamersensoren")
    for key, conf in (("outdoor_weather", CONF_OUTDOOR_WEATHER), ("outdoor_sensor", CONF_OUTDOOR_SENSOR)):
        if key in msg:
            options[conf] = msg[key] or None
            changed.append("buitentemperatuur")
    if options == dict(ctrl.entry.options):
        connection.send_result(msg["id"], settings_state(ctrl))
        return
    panel_ws.decision_log(hass, ctrl).note(f"Gewijzigd: {', '.join(dict.fromkeys(changed))} (kachel herlaadt)", _user(connection))
    entry = ctrl.entry
    hass.config_entries.async_update_entry(entry, options=options)
    connection.send_result(msg["id"], {"reloading": True})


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
                                  vol.Required("backup"): dict})
@websocket_api.async_response
async def ws_import_settings(hass, connection, msg):
    ctrl = panel_ws._controller(hass, connection, msg)
    if ctrl is None:
        return
    try:
        await import_backup(hass, ctrl, msg["backup"])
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


@websocket_api.websocket_command({vol.Required("type"): WS_HOUSE})
@websocket_api.async_response
async def ws_house(hass, connection, msg):
    """Fase 4d: the house's own outdoor fallback, used by any device that sets none itself.
    Plus the huis-energie sensors (2026-12-21, UI-koppeling van wat sinds "Huis-energie
    stap 1-2" al in House/energy_snapshot() bestaat) and a live energy_snapshot() so the
    Huis-netwerk-tekening kan tonen wat echt gemeten wordt, in plaats van te verzinnen."""
    house = await async_get_house(hass)
    connection.send_result(msg["id"], {
        "outdoor_weather": house.outdoor_weather, "outdoor_sensor": house.outdoor_sensor,
        "max_power_watts": house.max_power_watts,
        "p1_power_sensor": house.p1_power_sensor, "gas_sensor": house.gas_sensor,
        "hot_water_flow_sensor": house.hot_water_flow_sensor,
        "water_meter_sensor": house.water_meter_sensor,
        "boiler": dict(house.boiler),
        "sat_climate": house.sat_climate,
        "supply_temp_sensor": house.supply_temp_sensor, "return_temp_sensor": house.return_temp_sensor,
        "energy_snapshot": house.energy_snapshot(hass),
    })


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): WS_SET_HOUSE,
    vol.Optional("outdoor_weather"): vol.Any(None, vol.All(str, vol.Match(r"^(weather\.[a-z0-9_]+)?$"))),
    vol.Optional("outdoor_sensor"): vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$"))),
    # Huis-energie stap 3 (zie Beslissing 10): None (leeg) blijft "geen begrenzing" -
    # nooit een geraden ampere-/wattagewaarde, zie house.py.
    vol.Optional("max_power_watts"): vol.Any(None, vol.All(vol.Coerce(float), vol.Range(min=0))),
    vol.Optional("p1_power_sensor"): vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$"))),
    vol.Optional("gas_sensor"): vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$"))),
    vol.Optional("hot_water_flow_sensor"): vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$"))),
    vol.Optional("water_meter_sensor"): vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$"))),
    # Bouwplan stap 4: een of meer ketelvelden tegelijk; leeg/None wist dat veld.
    vol.Optional("sat_climate"): vol.Any(None, vol.All(str, vol.Match(r"^(climate\.[a-z0-9_]+)?$"))),
    vol.Optional("boiler"): {vol.In(BOILER_FIELDS): vol.Any(None, vol.All(str, vol.Match(r"^((binary_)?sensor\.[a-z0-9_]+)?$")))},
    vol.Optional("supply_temp_sensor"): vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$"))),
    vol.Optional("return_temp_sensor"): vol.Any(None, vol.All(str, vol.Match(r"^(sensor\.[a-z0-9_]+)?$"))),
})
@websocket_api.async_response
async def ws_set_house(hass, connection, msg):
    house = await async_get_house(hass)
    if "outdoor_weather" in msg:
        house.outdoor_weather = msg["outdoor_weather"] or None
    if "outdoor_sensor" in msg:
        house.outdoor_sensor = msg["outdoor_sensor"] or None
    if "max_power_watts" in msg:
        house.max_power_watts = msg["max_power_watts"]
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
    changed = set(msg) - {"id", "type"}
    if changed == {"max_power_watts"}:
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
    connection.send_result(msg["id"], {
        "outdoor_weather": house.outdoor_weather, "outdoor_sensor": house.outdoor_sensor,
        "max_power_watts": house.max_power_watts,
        "p1_power_sensor": house.p1_power_sensor, "gas_sensor": house.gas_sensor,
        "hot_water_flow_sensor": house.hot_water_flow_sensor,
        "water_meter_sensor": house.water_meter_sensor,
        "boiler": dict(house.boiler),
        "sat_climate": house.sat_climate,
        "supply_temp_sensor": house.supply_temp_sensor, "return_temp_sensor": house.return_temp_sensor,
        "energy_snapshot": house.energy_snapshot(hass),
    })
