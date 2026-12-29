"""Websocket commands for the VCC sidebar panel.

Every user may read. Commands that change settings come later and will be
admin only (websocket_api.require_admin).
"""
from __future__ import annotations

import voluptuous as vol
from homeassistant.auth.permissions.const import POLICY_CONTROL
from homeassistant.components import websocket_api
from homeassistant.core import callback
from homeassistant.exceptions import Unauthorized
from homeassistant.util import dt as dt_util

from .const import DOMAIN
from .core.anonymize import anonymize
from .energy_period import ws_energy_period
from .panel_data import paced, area_list, heater_list, panel_state, rooms_payload, virtual_entity_id
from .panel_log import DecisionLog

LOGS = f"{DOMAIN}_panel_logs"
RECORDS = f"{DOMAIN}_panel_records"
FORECASTS = f"{DOMAIN}_panel_forecasts"
WATCHES = f"{DOMAIN}_panel_shc_watch"

WS_LIST = f"{DOMAIN}/panel/heaters"
WS_STATE = f"{DOMAIN}/panel/state"
WS_SUBSCRIBE = f"{DOMAIN}/panel/subscribe"
WS_PATH = f"{DOMAIN}/panel/path"
WS_EXPORT_CAPTURE = f"{DOMAIN}/panel/export_capture"
WS_PATH_SUBSCRIBE = f"{DOMAIN}/panel/path/subscribe"
WS_SHC = f"{DOMAIN}/panel/shc"
WS_FORECASTS = f"{DOMAIN}/panel/forecasts"
WS_FORECASTS_SUBSCRIBE = f"{DOMAIN}/panel/forecasts/subscribe"
WS_ROOMS = f"{DOMAIN}/panel/rooms"
WS_ROOMS_SUBSCRIBE = f"{DOMAIN}/panel/rooms/subscribe"
WS_DISMISS_FAULT = f"{DOMAIN}/panel/dismiss_fault_notice"


@callback
def async_register(hass):
    websocket_api.async_register_command(hass, ws_heaters)
    websocket_api.async_register_command(hass, ws_energy_period)
    websocket_api.async_register_command(hass, ws_state)
    websocket_api.async_register_command(hass, ws_subscribe)
    websocket_api.async_register_command(hass, ws_path)
    websocket_api.async_register_command(hass, ws_export_capture)
    websocket_api.async_register_command(hass, ws_path_subscribe)
    websocket_api.async_register_command(hass, ws_forecasts)
    websocket_api.async_register_command(hass, ws_shc)
    websocket_api.async_register_command(hass, ws_forecasts_subscribe)
    websocket_api.async_register_command(hass, ws_rooms)
    websocket_api.async_register_command(hass, ws_rooms_subscribe)
    websocket_api.async_register_command(hass, ws_dismiss_fault)
    websocket_api.async_register_command(hass, ws_set_manual)


def _controller(hass, connection, msg):
    ctrl = hass.data.get(DOMAIN, {}).get(msg["entry_id"])
    if ctrl is None or not hasattr(ctrl, "source"):
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Heater not found")
        return None
    return ctrl


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/panel/set_manual", vol.Required("entry_id"): str,
                                  vol.Required("manual_power"): vol.In(("auto", "off"))})
@websocket_api.async_response
async def ws_set_manual(hass, connection, msg):
    """Temporary manual Off (or back to automatic) for a thermostat or valve. A heater with stages
    has this as its fan mode; these devices' VCC thermostats have no fan modes. Needs the right to
    control the VCC thermostat, like that climate service."""
    ctrl = _controller(hass, connection, msg)
    if ctrl is None:
        return
    entity_id = virtual_entity_id(hass, ctrl)
    if not connection.user.permissions.check_entity(entity_id, POLICY_CONTROL):
        raise Unauthorized(entity_id=entity_id, permission=POLICY_CONTROL)
    if msg["manual_power"] == "off" and not ctrl.power_control_enabled:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_ALLOWED,
                              "The device decides for itself (1:1 passthrough)")
        return
    await ctrl.set_fan(msg["manual_power"])
    connection.send_result(msg["id"], {"manual_power": ctrl.fan})


@websocket_api.websocket_command({vol.Required("type"): WS_LIST})
@callback
def ws_heaters(hass, connection, msg):
    connection.send_result(msg["id"], {"heaters": heater_list(hass), "areas": area_list(hass),
                                       "is_admin": bool(connection.user and connection.user.is_admin)})


@websocket_api.websocket_command({vol.Required("type"): WS_ROOMS})
@callback
def ws_rooms(hass, connection, msg):
    connection.send_result(msg["id"], rooms_payload(hass))


@websocket_api.websocket_command({vol.Required("type"): WS_ROOMS_SUBSCRIBE})
@callback
def ws_rooms_subscribe(hass, connection, msg):
    """Stap 4: the rooms at once, then on every change: a controller's own notify, a change of
    the room structure (_sync_rooms, which also reloads the list of controllers) and a renamed
    area. Listens to every loaded controller; re-attaches when a controller was replaced."""
    attached = {}  # entry_id -> (controller, unsubscribe)

    @callback
    def _send_now():
        connection.send_message(websocket_api.event_message(msg["id"], rooms_payload(hass)))

    _send, _stop = paced(hass, _send_now)

    @callback
    def _changed():
        _attach()
        _send()

    @callback
    def _attach():
        loaded = {eid: c for eid, c in hass.data.get(DOMAIN, {}).items() if hasattr(c, "source")}
        for eid in list(attached):
            if attached[eid][0] is not loaded.get(eid):
                attached.pop(eid)[1]()
        for eid, ctrl in loaded.items():
            if eid not in attached:
                attached[eid] = (ctrl, ctrl.subscribe(_changed))

    listeners = hass.data.setdefault(f"{DOMAIN}_rooms_listeners", [])
    listeners.append(_changed)

    @callback
    def _unsubscribe():
        _stop()
        if _changed in listeners:
            listeners.remove(_changed)
        for _ctrl, unsub in attached.values():
            unsub()
        attached.clear()

    connection.subscriptions[msg["id"]] = _unsubscribe
    _attach()
    connection.send_result(msg["id"])
    _send()


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): WS_DISMISS_FAULT, vol.Required("entry_id"): str})
@callback
def ws_dismiss_fault(hass, connection, msg):
    """Dempen van de storingsmelding in Notificaties (zie Controller.dismiss_fault_notice)."""
    ctrl = _controller(hass, connection, msg)
    if ctrl is not None:
        ctrl.dismiss_fault_notice()
        connection.send_result(msg["id"], {"dismissed": True})


@websocket_api.websocket_command({vol.Required("type"): WS_STATE, vol.Required("entry_id"): str})
@callback
def ws_state(hass, connection, msg):
    ctrl = _controller(hass, connection, msg)
    if ctrl is not None:
        connection.send_result(msg["id"], panel_state(hass, ctrl))


@websocket_api.websocket_command({vol.Required("type"): WS_SUBSCRIBE, vol.Required("entry_id"): str})
@callback
def ws_subscribe(hass, connection, msg):
    ctrl = _controller(hass, connection, msg)
    if ctrl is None:
        return

    @callback
    def _send():
        connection.send_message(websocket_api.event_message(msg["id"], panel_state(hass, ctrl)))

    connection.subscriptions[msg["id"]] = ctrl.subscribe(_send)
    connection.send_result(msg["id"])
    _send()


def decision_log(hass, ctrl):
    """The decision log of a heater (started by start_decision_log)."""
    logs = hass.data.setdefault(LOGS, {})
    log = logs.get(ctrl.entry.entry_id)
    if log is None or log.ctrl is not ctrl:
        # Not started yet (tests, or a call during setup): start without loading.
        log = DecisionLog(hass, ctrl, hass.data.setdefault(RECORDS, {}).get(ctrl.entry.entry_id))
        logs[ctrl.entry.entry_id] = log
        hass.data[RECORDS][ctrl.entry.entry_id] = log.records
        hass.async_create_task(log.start(load=False))
    return log


async def start_decision_log(hass, ctrl):
    logs = hass.data.setdefault(LOGS, {})
    old = logs.pop(ctrl.entry.entry_id, None)
    if old is not None:
        old.stop()
    log = DecisionLog(hass, ctrl, hass.data.setdefault(RECORDS, {}).get(ctrl.entry.entry_id))
    logs[ctrl.entry.entry_id] = log
    hass.data[RECORDS][ctrl.entry.entry_id] = log.records
    await log.start()


async def stop_decision_log(hass, entry_id):
    log = hass.data.get(LOGS, {}).pop(entry_id, None)
    if log is not None:
        log.stop()
        await log.async_flush()


def forecast_log(hass, ctrl):
    log = hass.data.get(FORECASTS, {}).get(ctrl.entry.entry_id)
    return log if log is not None and log.ctrl is ctrl else None


async def start_forecast_log(hass, ctrl):
    from .panel_forecast import ForecastLog
    await stop_forecast_log(hass, ctrl.entry.entry_id)
    log = ForecastLog(hass, ctrl)
    await log.start()
    hass.data.setdefault(FORECASTS, {})[ctrl.entry.entry_id] = log


async def stop_forecast_log(hass, entry_id):
    log = hass.data.get(FORECASTS, {}).pop(entry_id, None)
    if log is not None:
        log.stop()
        await log.async_flush()


@websocket_api.websocket_command({vol.Required("type"): WS_PATH, vol.Required("entry_id"): str,
                                  vol.Optional("since"): str, vol.Optional("until"): str,
                                  vol.Optional("limit", default=500): vol.All(int, vol.Range(min=1, max=5000))})
@callback
def ws_path(hass, connection, msg):
    ctrl = _controller(hass, connection, msg)
    if ctrl is not None:
        records = decision_log(hass, ctrl).between(msg.get("since"), msg.get("until"), msg["limit"])
        connection.send_result(msg["id"], {"records": records})


@websocket_api.websocket_command({vol.Required("type"): WS_EXPORT_CAPTURE, vol.Required("entry_id"): str})
@callback
def ws_export_capture(hass, connection, msg):
    """De stand en de beslissingen van een apparaat, zonder namen en ids: als bestand te delen."""
    ctrl = _controller(hass, connection, msg)
    if ctrl is None:
        return
    log = decision_log(hass, ctrl)
    connection.send_result(msg["id"], {"capture": anonymize({
        "format": "vcc_capture_v1",
        "exported": dt_util.utcnow().isoformat(),
        "state": panel_state(hass, ctrl),
        "records": log.between(None, None, 5000) if log else [],
    })})


@websocket_api.websocket_command({vol.Required("type"): WS_PATH_SUBSCRIBE, vol.Required("entry_id"): str})
@callback
def ws_path_subscribe(hass, connection, msg):
    ctrl = _controller(hass, connection, msg)
    if ctrl is None:
        return

    @callback
    def _send(record):
        connection.send_message(websocket_api.event_message(msg["id"], record))

    connection.subscriptions[msg["id"]] = decision_log(hass, ctrl).subscribe(_send)
    connection.send_result(msg["id"])


@websocket_api.websocket_command({vol.Required("type"): WS_FORECASTS, vol.Required("entry_id"): str})
@callback
def ws_forecasts(hass, connection, msg):
    ctrl = _controller(hass, connection, msg)
    if ctrl is None:
        return
    log = forecast_log(hass, ctrl)
    connection.send_result(msg["id"], {"records": list(log.records) if log else []})


@websocket_api.websocket_command({vol.Required("type"): WS_FORECASTS_SUBSCRIBE, vol.Required("entry_id"): str})
@callback
def ws_forecasts_subscribe(hass, connection, msg):
    ctrl = _controller(hass, connection, msg)
    if ctrl is None:
        return
    log = forecast_log(hass, ctrl)

    @callback
    def _send(record):
        connection.send_message(websocket_api.event_message(msg["id"], record))

    connection.subscriptions[msg["id"]] = log.subscribe(_send) if log else (lambda: None)
    connection.send_result(msg["id"])


async def start_shc_watch(hass, ctrl):
    from .panel_data import virtual_entity_id
    from .panel_shc import ShcWatch
    await stop_shc_watch(hass, ctrl.entry.entry_id)
    watch = ShcWatch(hass, ctrl, virtual_entity_id(hass, ctrl))
    await watch.start()
    hass.data.setdefault(WATCHES, {})[ctrl.entry.entry_id] = watch


async def stop_shc_watch(hass, entry_id):
    watch = hass.data.get(WATCHES, {}).pop(entry_id, None)
    if watch is not None:
        watch.stop()
        await watch.async_flush()


@websocket_api.websocket_command({vol.Required("type"): WS_SHC, vol.Required("entry_id"): str})
@websocket_api.async_response
async def ws_shc(hass, connection, msg):
    from .panel_shc import shc_state
    ctrl = _controller(hass, connection, msg)
    if ctrl is not None:
        watch = hass.data.get(WATCHES, {}).get(ctrl.entry.entry_id)
        connection.send_result(msg["id"], await shc_state(hass, ctrl, watch))
