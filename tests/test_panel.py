"""Sidebar panel: read-only websocket data and panel registration."""
from unittest.mock import AsyncMock, patch

from homeassistant.core import HomeAssistant

from custom_components.eurom_virtual_climate import panel
from custom_components.eurom_virtual_climate.const import DOMAIN
from custom_components.eurom_virtual_climate.panel_data import json_safe

from .conftest import PHYSICAL, VIRTUAL


async def test_heaters_lists_configured_heater(hass: HomeAssistant, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/heaters"})
    msg = await client.receive_json()
    assert msg["success"]
    heaters = msg["result"]["heaters"]
    assert heaters == [{"entry_id": controller.entry.entry_id, "name": "Virtual Eurom",
                        "source": PHYSICAL, "climate": VIRTUAL}]
    assert msg["result"]["is_admin"] is True


async def test_state_has_overview_fields(hass: HomeAssistant, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/state", "entry_id": controller.entry.entry_id})
    msg = await client.receive_json()
    assert msg["success"]
    state = msg["result"]
    for key in ("target", "eurom_reading", "delta", "status", "reason", "actual_power",
                "operating_mode", "values", "band", "decision", "measurement"):
        assert key in state
    assert state["source"] == PHYSICAL
    assert state["eurom_reading"] == 17
    assert state["decision"] is None  # until the learning phase adds it


async def test_unknown_heater_is_an_error(hass: HomeAssistant, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/state", "entry_id": "nope"})
    msg = await client.receive_json()
    assert not msg["success"]
    assert msg["error"]["code"] == "not_found"


async def test_subscribe_pushes_updates(hass: HomeAssistant, controller, eurom, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/subscribe", "entry_id": controller.entry.entry_id})
    assert (await client.receive_json())["success"]
    first = await client.receive_json()
    assert first["type"] == "event" and first["event"]["eurom_reading"] == 17
    eurom.set_room(19)
    await hass.async_block_till_done()
    while True:
        msg = await client.receive_json()
        if msg["event"]["eurom_reading"] == 19:
            break
    # Unsubscribing removes the controller listener again.
    before = len(controller._listeners)
    await client.send_json({"id": 2, "type": "unsubscribe_events", "subscription": 1})
    while (await client.receive_json())["id"] != 2:
        pass
    assert len(controller._listeners) == before - 1


async def test_non_admin_may_read(hass: HomeAssistant, controller, hass_ws_client, hass_read_only_access_token):
    client = await hass_ws_client(hass, hass_read_only_access_token)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/state", "entry_id": controller.entry.entry_id})
    assert (await client.receive_json())["success"]
    await client.send_json({"id": 2, "type": f"{DOMAIN}/panel/heaters"})
    assert (await client.receive_json())["result"]["is_admin"] is False


async def test_decision_dict_is_passed_through(hass: HomeAssistant, controller, hass_ws_client):
    controller.decision = {"room": 16.4, "requested": 52.0, "plan": "25 min low, 5 min medium",
                           "bad": float("nan")}
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/state", "entry_id": controller.entry.entry_id})
    decision = (await client.receive_json())["result"]["decision"]
    assert decision == {"room": 16.4, "requested": 52.0, "plan": "25 min low, 5 min medium", "bad": None}


async def test_panel_registered_once_and_removed_with_last_heater(hass: HomeAssistant, controller):
    hass.data.pop(panel._PANEL_DONE, None)
    hass.config.components.add("frontend")
    with patch.object(panel.panel_custom, "async_register_panel", AsyncMock()) as register, \
            patch.object(panel.frontend, "async_remove_panel") as remove:
        await panel.async_setup_panel(hass)
        await panel.async_setup_panel(hass)
        assert register.call_count == 1
        kwargs = register.call_args.kwargs
        assert kwargs["frontend_url_path"] == "vcc"
        assert kwargs["require_admin"] is False
        assert kwargs["module_url"].startswith("/eurom_virtual_climate_panel/vcc-panel.js?v=")
        await hass.config_entries.async_unload(controller.entry.entry_id)
        remove.assert_called_once_with(hass, "vcc", warn_if_unknown=False)


def test_json_safe_handles_odd_values():
    class Part:
        def __init__(self):
            self.a, self._hidden = 1.5, 2
    assert json_safe({"x": (1, 2), "p": Part(), "inf": float("inf")}) == {"x": [1, 2], "p": {"a": 1.5}, "inf": None}
