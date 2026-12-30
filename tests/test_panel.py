"""Sidebar panel: read-only websocket data and panel registration."""
from unittest.mock import AsyncMock, patch

from homeassistant.core import HomeAssistant

from custom_components.virtual_climate_controller import panel
from custom_components.virtual_climate_controller.const import DOMAIN
from custom_components.virtual_climate_controller.panel_data import json_safe

from .conftest import PHYSICAL, VIRTUAL


async def test_heaters_lists_configured_heater(hass: HomeAssistant, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/heaters"})
    msg = await client.receive_json()
    assert msg["success"]
    heaters = msg["result"]["heaters"]
    assert len(heaters) == 1
    heater = heaters[0]
    assert {k: heater[k] for k in ("entry_id", "name", "source", "climate")} == {
        "entry_id": controller.entry.entry_id, "name": "Virtual Eurom", "source": PHYSICAL, "climate": VIRTUAL}
    assert heater["climate_name"] == "Virtual Eurom"
    assert heater["devices"]["vcc"]  # the VCC device exists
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
    assert not state["decision"]  # empty until there is a room and Eurom value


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


def _calls_for(register, url_path):
    """Calls to async_register_panel for one frontend_url_path (today just "vcc":
    the fase 4e UI redesign's dev panel was cut over to be the only panel, see
    panel.py's _panel_version/async_setup_panel)."""
    return [c for c in register.call_args_list if c.kwargs["frontend_url_path"] == url_path]


async def test_panel_registered_once_and_removed_with_last_heater(hass: HomeAssistant, controller):
    hass.data.pop(panel._PANEL_DONE, None)
    hass.config.components.add("frontend")
    with patch.object(panel.panel_custom, "async_register_panel", AsyncMock()) as register, \
            patch.object(panel.frontend, "async_remove_panel") as remove:
        await panel.async_setup_panel(hass)
        await panel.async_setup_panel(hass)
        vcc_calls = _calls_for(register, "vcc")
        assert len(vcc_calls) == 1
        kwargs = vcc_calls[0].kwargs
        assert kwargs["frontend_url_path"] == "vcc"
        assert kwargs["require_admin"] is False
        # De versie zit in het pad, zodat ook de relatief geimporteerde modules na een update vers zijn.
        assert kwargs["module_url"] == f"{panel.STATIC_URL}-{panel._panel_version()}/vcc-panel-dev.js"
        # A reload of the only heater keeps the page: a browser on it would jump away.
        await hass.config_entries.async_reload(controller.entry.entry_id)
        await hass.async_block_till_done()
        remove.assert_not_called()
        assert len(_calls_for(register, "vcc")) == 1
        await hass.config_entries.async_remove(controller.entry.entry_id)
        await hass.async_block_till_done()
        remove.assert_any_call(hass, "vcc", warn_if_unknown=False)


async def test_panel_goes_when_the_only_heater_is_disabled(hass: HomeAssistant, controller):
    from homeassistant.config_entries import ConfigEntryDisabler

    hass.data.pop(panel._PANEL_DONE, None)
    hass.config.components.add("frontend")
    with patch.object(panel.panel_custom, "async_register_panel", AsyncMock()), \
            patch.object(panel.frontend, "async_remove_panel") as remove:
        await panel.async_setup_panel(hass)
        await hass.config_entries.async_set_disabled_by(controller.entry.entry_id, ConfigEntryDisabler.USER)
        await hass.async_block_till_done()
        remove.assert_any_call(hass, "vcc", warn_if_unknown=False)


async def test_heaters_starting_together_register_the_panel_once(hass: HomeAssistant, controller):
    """Two heaters set up at the same time; before 0.8.1 the second failed with "Overwriting panel vcc"."""
    import asyncio
    hass.data.pop(panel._PANEL_DONE, None)
    hass.config.components.add("frontend")
    with patch.object(panel.panel_custom, "async_register_panel", AsyncMock()) as register:
        await asyncio.gather(panel.async_setup_panel(hass), panel.async_setup_panel(hass))
    assert len(_calls_for(register, "vcc")) == 1


def test_json_safe_handles_odd_values():
    class Part:
        def __init__(self):
            self.a, self._hidden = 1.5, 2
    assert json_safe({"x": (1, 2), "p": Part(), "inf": float("inf")}) == {"x": [1, 2], "p": {"a": 1.5}, "inf": None}


async def test_decision_log_records_changes(hass: HomeAssistant, controller, eurom, hass_ws_client):
    from custom_components.virtual_climate_controller.panel_log import MAX_RECORDS
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/path/subscribe", "entry_id": controller.entry.entry_id})
    assert (await client.receive_json())["success"]
    eurom.set_room(20)
    await hass.async_block_till_done(wait_background_tasks=True)
    pushed = await client.receive_json()
    assert pushed["type"] == "event" and "kind" in pushed["event"] and "state" in pushed["event"]
    await client.send_json({"id": 2, "type": f"{DOMAIN}/panel/path", "entry_id": controller.entry.entry_id})
    msg = await client.receive_json()
    while msg.get("id") != 2:
        msg = await client.receive_json()
    records = msg["result"]["records"]
    assert records and len(records) <= MAX_RECORDS
    assert records[-1]["state"]["eurom_reading"] == 20
    # Same state again does not add a record.
    count = len(records)
    controller.notify()
    from custom_components.virtual_climate_controller.panel_ws import decision_log
    assert len(decision_log(hass, controller).records) == count


def test_classify_kinds():
    from custom_components.virtual_climate_controller.panel_log import classify
    base = {"target": 19, "mode": "heat", "manual_power": "auto", "reason": "", "last_action": "", "decision": None}
    assert classify({**base, "target": 20}, base) == "shc"
    assert classify({**base, "reason": "Overshoot safety off"}, base) == "safety"
    assert classify({**base, "manual_power": "low"}, base) == "manual"
    assert classify({**base, "status": "Hand control on the Eurom until 22:15"}, base) == "manual"
    assert classify({**base, "decision": {"applied": "learning"}}, base) == "learning"
    assert classify(base, base) == "stage"
    # VCC's own command being confirmed is not hand control (0.8.1b2).
    assert classify({**base, "last_action": "Physical fan confirmed: medium", "feedback": {"last_source": "controller"}}, base) == "stage"
    assert classify({**base, "last_action": "Physical fan override adopted: high", "feedback": {"last_source": "physical_or_app"}}, base) == "manual"


async def test_decision_log_stops_on_unload(hass: HomeAssistant, controller):
    from custom_components.virtual_climate_controller.panel_ws import LOGS
    assert controller.entry.entry_id in hass.data[LOGS]
    await hass.config_entries.async_unload(controller.entry.entry_id)
    assert controller.entry.entry_id not in hass.data[LOGS]


async def test_state_includes_measurement(hass: HomeAssistant, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/state", "entry_id": controller.entry.entry_id})
    result = (await client.receive_json())["result"]
    m = result["measurement"]
    assert m["room_source"] in ("heater_reading", "heater_minus_lead", "sensor_group", "none")
    assert "room_temperature" in m
    assert isinstance(m["warnings"], list)  # the page shows these above the room picture
    assert isinstance(result["room_sensors"], list)
    assert all({"entity_id", "include", "weight", "correction"} <= set(x) for x in result["room_sensors"])


async def test_forecasts_stored_per_block(hass: HomeAssistant, controller, hass_ws_client, freezer):
    from datetime import timedelta
    from custom_components.virtual_climate_controller import panel_forecast
    from custom_components.virtual_climate_controller.panel_ws import forecast_log
    log = forecast_log(hass, controller)
    assert log is not None and log.records == []
    fc = [[m, 17.0 + m / 100] for m in range(0, 65, 5)]
    controller.decision = {"forecast": fc, "forecast_without": fc, "stage": "low", "requested": 45.0}
    controller.notify()
    assert len(log.records) == 1 and log.records[0]["forecast"][-1] == [60.0, 17.6]
    controller.notify()  # same block: no new record
    assert len(log.records) == 1
    controller.decision = {**controller.decision, "stage": "medium"}
    controller.notify()  # stage change starts a new block
    assert len(log.records) == 2
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/forecasts", "entry_id": controller.entry.entry_id})
    assert len((await client.receive_json())["result"]["records"]) == 2
    freezer.tick(timedelta(minutes=panel_forecast.BLOCK_MINUTES + 1))
    controller.decision = {"forecast": fc, "forecast_without": fc, "stage": "medium", "requested": 45.0}
    controller.notify()
    assert len(log.records) == 3
    controller.decision = {"forecast": None}
    controller.notify()
    assert len(log.records) == 3


async def test_forecasts_survive_reload_and_expire(hass: HomeAssistant, controller, freezer):
    from datetime import timedelta
    from custom_components.virtual_climate_controller.panel_ws import forecast_log
    controller.decision = {"forecast": [[0, 17], [60, 18]], "stage": "low"}
    controller.notify()
    entry_id = controller.entry.entry_id
    await hass.config_entries.async_reload(entry_id)
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][entry_id]
    assert len(forecast_log(hass, ctrl).records) == 1
    freezer.tick(timedelta(days=8))
    ctrl.decision = {"forecast": [[0, 17], [60, 18]], "stage": "low"}
    ctrl.notify()
    records = forecast_log(hass, ctrl).records
    assert len(records) == 1 and records[0]["time"] > "2026"


def test_forecast_points_are_validated():
    from custom_components.virtual_climate_controller.panel_forecast import _points
    assert _points([[0, "17.04"], ["x", 1], [5]]) == [[0.0, 17.04]]
    assert _points(None) is None and _points([]) is None


async def test_shc_tab_sees_calls_changes_and_rooms(hass: HomeAssistant, controller, hass_ws_client):
    from homeassistant.config_entries import ConfigSubentryData
    from pytest_homeassistant.common import MockConfigEntry
    shc = MockConfigEntry(domain="advanced_climate", title="Huis", data={},
                          subentries_data=[ConfigSubentryData(data={"thermostats": [VIRTUAL]}, subentry_type="room",
                                                              title="Kamer 1", unique_id="room1")])
    shc.add_to_hass(hass)
    MockConfigEntry(domain="other", title="Niets", data={"x": "climate.elders"}).add_to_hass(hass)
    await hass.services.async_call("climate", "set_temperature", {"entity_id": VIRTUAL, "temperature": 19}, blocking=True)
    await hass.services.async_call("climate", "set_hvac_mode", {"entity_id": VIRTUAL, "hvac_mode": "auto"}, blocking=True)
    await hass.services.async_call("climate", "set_temperature", {"entity_id": PHYSICAL, "temperature": 30}, blocking=True)
    await hass.async_block_till_done()
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/shc", "entry_id": controller.entry.entry_id})
    result = (await client.receive_json())["result"]
    assert [link["title"] for link in result["links"]] == ["Huis"]
    assert result["links"][0]["manages"] and result["links"][0]["rooms"][0]["title"] == "Kamer 1"
    assert [c["service"] for c in result["calls"]] == ["set_temperature", "set_hvac_mode"]
    assert result["calls"][0]["data"] == {"temperature": 19}
    assert result["warnings"] == []
    targets = [c["target"] for c in result["changes"]]
    assert 19 in targets
    change = next(c for c in result["changes"] if c["target"] == 19)
    assert change["service"] == "set_temperature" and change["by"] == "integration"


async def test_shc_found_by_domain_without_mention(hass: HomeAssistant, controller):
    from pytest_homeassistant.common import MockConfigEntry
    from custom_components.virtual_climate_controller.panel_shc import find_links
    MockConfigEntry(domain="advanced_climate", title="Huis", data={}).add_to_hass(hass)
    links = find_links(hass, VIRTUAL)
    assert len(links) == 1 and links[0]["is_shc"] and not links[0]["manages"]


async def test_shc_history_survives_reload(hass: HomeAssistant, controller):
    from custom_components.virtual_climate_controller.panel_ws import WATCHES
    await hass.services.async_call("climate", "set_temperature", {"entity_id": VIRTUAL, "temperature": 18}, blocking=True)
    await hass.async_block_till_done()
    entry_id = controller.entry.entry_id
    await hass.config_entries.async_reload(entry_id)
    await hass.async_block_till_done()
    watch = hass.data[WATCHES][entry_id]
    assert any(c["service"] == "set_temperature" for c in watch.calls)
    assert any(c["target"] == 18 for c in watch.changes)


def test_shc_warnings():
    from custom_components.virtual_climate_controller.panel_shc import warning_for
    assert warning_for("set_temperature", {"temperature": 19}) is None
    assert warning_for("set_hvac_mode", {"hvac_mode": "auto"}) is None  # Auto is a mode since 0.8.0b6
    assert warning_for("set_hvac_mode", {"hvac_mode": "cool"}) == "stuurt hvac_mode cool"
    assert warning_for("set_preset_mode", {"preset_mode": "eco"}) == "stuurt set_preset_mode"
    assert warning_for("set_fan_mode", {"fan_mode": "low"}) is None


async def test_regelpad_throttles_routine_changes_and_persists(hass: HomeAssistant, controller, freezer):
    from datetime import timedelta
    from custom_components.virtual_climate_controller import panel_log
    from custom_components.virtual_climate_controller.panel_ws import decision_log
    log = decision_log(hass, controller)
    base = dict(controller.decision or {})
    controller.decision = {**base, "stage": "low", "requested": 40.0, "room": 16.0}
    controller.notify()
    count = len(log.records)
    controller.decision = {**controller.decision, "requested": 41.3, "room": 16.2}
    controller.notify()  # only numbers changed, within 5 minutes: no record
    assert len(log.records) == count
    freezer.tick(timedelta(minutes=panel_log.ROUTINE_MINUTES + 1))
    controller.decision = {**controller.decision, "requested": 43.0}
    controller.notify()  # numbers changed after 5 minutes: one record
    assert len(log.records) == count + 1
    controller.decision = {**controller.decision, "stage": "medium"}
    controller.notify()  # stage change: always a record
    assert len(log.records) == count + 2
    assert "learner" not in log.records[-1]["state"]

    entry_id = controller.entry.entry_id
    await hass.config_entries.async_unload(entry_id)
    await hass.async_block_till_done()
    # A fresh start (as after a restart) loads the stored records.
    from custom_components.virtual_climate_controller.panel_ws import RECORDS
    hass.data[RECORDS].pop(entry_id, None)
    await hass.config_entries.async_setup(entry_id)
    await hass.async_block_till_done()
    reloaded = decision_log(hass, hass.data[DOMAIN][entry_id])
    assert len(reloaded.records) >= count + 2


async def test_regelpad_period_query(hass: HomeAssistant, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/path", "entry_id": controller.entry.entry_id,
                            "since": "2000-01-01T00:00:00+00:00", "until": "2000-01-02T00:00:00+00:00"})
    assert (await client.receive_json())["result"]["records"] == []
