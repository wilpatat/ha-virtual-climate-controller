"""Websocket commands for the VCC sidebar panel.

Every user may read. Commands that change settings come later and will be
admin only (websocket_api.require_admin).
"""
from __future__ import annotations

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import callback

from .const import DOMAIN
from .panel_data import heater_list, panel_state
from .panel_log import DecisionLog

LOGS = f"{DOMAIN}_panel_logs"
RECORDS = f"{DOMAIN}_panel_records"
FORECASTS = f"{DOMAIN}_panel_forecasts"
WATCHES = f"{DOMAIN}_panel_shc_watch"

WS_LIST = f"{DOMAIN}/panel/heaters"
WS_STATE = f"{DOMAIN}/panel/state"
WS_SUBSCRIBE = f"{DOMAIN}/panel/subscribe"
WS_PATH = f"{DOMAIN}/panel/path"
WS_PATH_SUBSCRIBE = f"{DOMAIN}/panel/path/subscribe"
WS_SHC = f"{DOMAIN}/panel/shc"
WS_FORECASTS = f"{DOMAIN}/panel/forecasts"
WS_FORECASTS_SUBSCRIBE = f"{DOMAIN}/panel/forecasts/subscribe"


@callback
def async_register(hass):
    websocket_api.async_register_command(hass, ws_heaters)
    websocket_api.async_register_command(hass, ws_state)
    websocket_api.async_register_command(hass, ws_subscribe)
    websocket_api.async_register_command(hass, ws_path)
    websocket_api.async_register_command(hass, ws_path_subscribe)
    websocket_api.async_register_command(hass, ws_forecasts)
    websocket_api.async_register_command(hass, ws_shc)
    websocket_api.async_register_command(hass, ws_forecasts_subscribe)


def _controller(hass, connection, msg):
    ctrl = hass.data.get(DOMAIN, {}).get(msg["entry_id"])
    if ctrl is None or not hasattr(ctrl, "source"):
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Heater not found")
        return None
    return ctrl


@websocket_api.websocket_command({vol.Required("type"): WS_LIST})
@callback
def ws_heaters(hass, connection, msg):
    connection.send_result(msg["id"], {"heaters": heater_list(hass),
                                       "is_admin": bool(connection.user and connection.user.is_admin)})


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
    """The decision log of a heater, started on first use."""
    logs = hass.data.setdefault(LOGS, {})
    log = logs.get(ctrl.entry.entry_id)
    if log is None or log.ctrl is not ctrl:
        if log is not None:
            log.stop()
        records = hass.data.setdefault(RECORDS, {}).get(ctrl.entry.entry_id)
        log = logs[ctrl.entry.entry_id] = DecisionLog(hass, ctrl, records)
        hass.data[RECORDS][ctrl.entry.entry_id] = log.records
    return log


@callback
def stop_decision_log(hass, entry_id):
    log = hass.data.get(LOGS, {}).pop(entry_id, None)
    if log is not None:
        log.stop()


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
                                  vol.Optional("limit", default=500): vol.All(int, vol.Range(min=1, max=500))})
@callback
def ws_path(hass, connection, msg):
    ctrl = _controller(hass, connection, msg)
    if ctrl is not None:
        records = list(decision_log(hass, ctrl).records)[-msg["limit"]:]
        connection.send_result(msg["id"], {"records": records})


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


@callback
def start_call_watch(hass, ctrl):
    from .panel_data import virtual_entity_id
    from .panel_shc import CallWatch
    stop_call_watch(hass, ctrl.entry.entry_id)
    hass.data.setdefault(WATCHES, {})[ctrl.entry.entry_id] = CallWatch(hass, ctrl, virtual_entity_id(hass, ctrl))


@callback
def stop_call_watch(hass, entry_id):
    watch = hass.data.get(WATCHES, {}).pop(entry_id, None)
    if watch is not None:
        watch.stop()


@websocket_api.websocket_command({vol.Required("type"): WS_SHC, vol.Required("entry_id"): str})
@callback
def ws_shc(hass, connection, msg):
    from .panel_shc import shc_state
    ctrl = _controller(hass, connection, msg)
    if ctrl is not None:
        connection.send_result(msg["id"], shc_state(hass, ctrl, hass.data.get(WATCHES, {}).get(ctrl.entry.entry_id)))
