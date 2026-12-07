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

WS_LIST = f"{DOMAIN}/panel/heaters"
WS_STATE = f"{DOMAIN}/panel/state"
WS_SUBSCRIBE = f"{DOMAIN}/panel/subscribe"


@callback
def async_register(hass):
    websocket_api.async_register_command(hass, ws_heaters)
    websocket_api.async_register_command(hass, ws_state)
    websocket_api.async_register_command(hass, ws_subscribe)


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
