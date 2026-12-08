"""Panel settings: everyone reads, admins change, every change is noted."""
from homeassistant.core import HomeAssistant

from custom_components.eurom_virtual_climate.const import DOMAIN
from custom_components.eurom_virtual_climate.panel_ws import decision_log


async def _call(client, payload, msg_id=1):
    await client.send_json({"id": msg_id, **payload})
    msg = await client.receive_json()
    while msg.get("id") != msg_id:
        msg = await client.receive_json()
    return msg


async def test_settings_readable_by_everyone(hass: HomeAssistant, controller, hass_ws_client, hass_read_only_access_token):
    client = await hass_ws_client(hass, hass_read_only_access_token)
    msg = await _call(client, {"type": f"{DOMAIN}/panel/settings", "entry_id": controller.entry.entry_id})
    assert msg["success"]
    specs = {s["key"]: s for s in msg["result"]["specs"]}
    assert specs["medium"]["value"] == 0.5 and specs["medium"]["min"] == 0.5
    assert [s["entity_id"] for s in msg["result"]["room_sensors"]] == ["sensor.test_room"]


async def test_non_admin_cannot_change(hass: HomeAssistant, controller, hass_ws_client, hass_read_only_access_token):
    client = await hass_ws_client(hass, hass_read_only_access_token)
    for i, payload in enumerate([
        {"type": f"{DOMAIN}/panel/set_value", "key": "hysteresis", "value": 0.3},
        {"type": f"{DOMAIN}/panel/set_operating_mode", "operating_mode": "eco"},
        {"type": f"{DOMAIN}/panel/set_options", "outdoor_weather": "weather.home"},
    ], start=1):
        msg = await _call(client, {**payload, "entry_id": controller.entry.entry_id}, i)
        assert not msg["success"] and msg["error"]["code"] == "unauthorized"
    assert controller.values["hysteresis"] == 0.5


async def test_admin_sets_value_and_it_is_noted(hass: HomeAssistant, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": f"{DOMAIN}/panel/set_value", "entry_id": controller.entry.entry_id,
                               "key": "hysteresis", "value": 0.3})
    assert msg["success"]
    assert controller.values["hysteresis"] == 0.3
    last = decision_log(hass, controller).records[-1]
    assert last["kind"] == "settings" and "0.5" in last["note"] and "0.3" in last["note"]


async def test_set_value_limits(hass: HomeAssistant, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    out_of_range = await _call(client, {"type": f"{DOMAIN}/panel/set_value", "entry_id": controller.entry.entry_id,
                                        "key": "hysteresis", "value": 5}, 1)
    unknown = await _call(client, {"type": f"{DOMAIN}/panel/set_value", "entry_id": controller.entry.entry_id,
                                   "key": "nope", "value": 1}, 2)
    medium_above_high = await _call(client, {"type": f"{DOMAIN}/panel/set_value", "entry_id": controller.entry.entry_id,
                                             "key": "medium", "value": 2}, 3)
    assert not out_of_range["success"] and not unknown["success"] and not medium_above_high["success"]
    assert controller.values["medium"] == 0.5


async def test_admin_sets_room_sensors_and_heater_reloads(hass: HomeAssistant, controller, hass_ws_client):
    hass.states.async_set("sensor.kamer", "18.4", {"unit_of_measurement": "°C"})
    entry_id = controller.entry.entry_id
    decision_log(hass, controller).note("marker")
    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": f"{DOMAIN}/panel/set_options", "entry_id": entry_id,
                               "room_sensors": [{"entity_id": "sensor.kamer", "weight": 2, "correction": -0.5}],
                               "outdoor_weather": "weather.buienradar"})
    assert msg["success"]
    await hass.async_block_till_done()
    entry = hass.config_entries.async_get_entry(entry_id)
    assert entry.options["room_sensors"] == [{"entity_id": "sensor.kamer", "include": True, "weight": 2.0, "correction": -0.5}]
    assert entry.options["outdoor_weather"] == "weather.buienradar"
    new_ctrl = hass.data[DOMAIN][entry_id]
    assert new_ctrl is not controller
    # The Regelpad keeps its history across the reload.
    notes = [r.get("note") for r in decision_log(hass, new_ctrl).records]
    assert "marker" in notes and any(n and "kamersensoren" in n for n in notes)


async def test_set_options_survive_restart(hass: HomeAssistant, controller, hass_ws_client, hass_storage):
    """What the panel saves lands in the config entry on disk, so a restart keeps it."""
    from datetime import timedelta

    from homeassistant.util import dt as dt_util
    from pytest_homeassistant_custom_component.common import async_fire_time_changed

    hass.states.async_set("sensor.kamer", "18.4", {"unit_of_measurement": "°C"})
    entry_id = controller.entry.entry_id
    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": f"{DOMAIN}/panel/set_options", "entry_id": entry_id,
                               "room_sensors": [{"entity_id": "sensor.kamer"}],
                               "outdoor_weather": "weather.buienradar"})
    assert msg["success"]
    await hass.async_block_till_done()
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=30))
    await hass.async_block_till_done()
    stored = next(e for e in hass_storage["core.config_entries"]["data"]["entries"] if e["entry_id"] == entry_id)
    assert [s["entity_id"] for s in stored["options"]["room_sensors"]] == ["sensor.kamer"]
    assert stored["options"]["outdoor_weather"] == "weather.buienradar"
    # The panel reads back the same options the Configure dialog shows.
    msg = await _call(client, {"type": f"{DOMAIN}/panel/settings", "entry_id": entry_id}, 2)
    assert [s["entity_id"] for s in msg["result"]["room_sensors"]] == ["sensor.kamer"]
    assert msg["result"]["outdoor_weather"] == "weather.buienradar"


async def test_set_options_rejects_bad_input(hass: HomeAssistant, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    dup = await _call(client, {"type": f"{DOMAIN}/panel/set_options", "entry_id": controller.entry.entry_id,
                               "room_sensors": [{"entity_id": "sensor.a"}, {"entity_id": "sensor.a"}]}, 1)
    bad = await _call(client, {"type": f"{DOMAIN}/panel/set_options", "entry_id": controller.entry.entry_id,
                               "room_sensors": [{"entity_id": "light.a"}]}, 2)
    assert not dup["success"] and not bad["success"]


async def test_reset_learning_admin_only(hass: HomeAssistant, controller, hass_ws_client, hass_read_only_access_token):
    calls = []

    async def reset():
        calls.append(True)
    controller.reset_learning = reset
    viewer = await hass_ws_client(hass, hass_read_only_access_token)
    msg = await _call(viewer, {"type": f"{DOMAIN}/panel/reset_learning", "entry_id": controller.entry.entry_id})
    assert not msg["success"] and not calls
    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/reset_learning", "entry_id": controller.entry.entry_id})
    assert msg["success"] and calls == [True]
    assert decision_log(hass, controller).records[-1]["note"] == "Geleerde waarden gewist"


async def test_reset_learning_without_learner(hass: HomeAssistant, controller, hass_ws_client):
    if hasattr(controller, "reset_learning"):
        return
    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/reset_learning", "entry_id": controller.entry.entry_id})
    assert msg["error"]["code"] == "not_supported"


async def test_set_area_puts_heater_in_a_room(hass: HomeAssistant, controller, hass_ws_client):
    from homeassistant.helpers import area_registry as ar

    room = ar.async_get(hass).async_create("Woonkamer")
    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": f"{DOMAIN}/panel/heaters"})
    assert msg["result"]["heaters"][0]["area_id"] is None
    assert {"area_id": room.id, "name": "Woonkamer"} in msg["result"]["areas"]
    msg = await _call(client, {"type": f"{DOMAIN}/panel/set_area", "entry_id": controller.entry.entry_id, "area_id": room.id}, 2)
    assert msg["success"] and msg["result"] == {"area_id": room.id}
    msg = await _call(client, {"type": f"{DOMAIN}/panel/heaters"}, 3)
    assert msg["result"]["heaters"][0]["area_id"] == room.id
    assert decision_log(hass, controller).records[-1]["note"] == "Ruimte: Woonkamer"
    msg = await _call(client, {"type": f"{DOMAIN}/panel/set_area", "entry_id": controller.entry.entry_id, "area_id": None}, 4)
    assert msg["success"]
    msg = await _call(client, {"type": f"{DOMAIN}/panel/heaters"}, 5)
    assert msg["result"]["heaters"][0]["area_id"] is None


async def test_set_area_rejects_unknown_area_and_viewers(hass: HomeAssistant, controller, hass_ws_client, hass_read_only_access_token):
    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": f"{DOMAIN}/panel/set_area", "entry_id": controller.entry.entry_id, "area_id": "nope"})
    assert not msg["success"] and msg["error"]["code"] == "not_found"
    viewer = await hass_ws_client(hass, hass_read_only_access_token)
    msg = await _call(viewer, {"type": f"{DOMAIN}/panel/set_area", "entry_id": controller.entry.entry_id, "area_id": None}, 2)
    assert not msg["success"] and msg["error"]["code"] == "unauthorized"


async def test_set_options_refuses_a_sensor_of_another_heater(hass: HomeAssistant, controller, hass_ws_client):
    """One sensor belongs to one room: the page refuses a sensor another VCC heater uses."""
    from pytest_homeassistant_custom_component.common import MockConfigEntry

    other = MockConfigEntry(domain=DOMAIN, title="Andere kachel", data={}, options={"room_sensors": [{"entity_id": "sensor.gedeeld"}]})
    other.add_to_hass(hass)
    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": f"{DOMAIN}/panel/set_options", "entry_id": controller.entry.entry_id,
                               "room_sensors": [{"entity_id": "sensor.gedeeld"}]})
    assert not msg["success"]
    assert msg["error"]["code"] == "sensor_shared"
    assert msg["error"]["message"] == "sensor.gedeeld is already used by Andere kachel"
    assert controller.entry.options.get("room_sensors", []) == [] or all(
        s["entity_id"] != "sensor.gedeeld" for s in controller.entry.options.get("room_sensors", []))


async def test_reset_calibration_admin_only(hass: HomeAssistant, controller, hass_ws_client, hass_read_only_access_token):
    controller.measurement.lead_learner.learned["high"] = [5.0, 4]
    viewer = await hass_ws_client(hass, hass_read_only_access_token)
    msg = await _call(viewer, {"type": f"{DOMAIN}/panel/reset_calibration", "entry_id": controller.entry.entry_id})
    assert not msg["success"] and controller.measurement.lead_learner.calibrated("high")
    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/reset_learning", "entry_id": controller.entry.entry_id}, 1)
    assert msg["success"] and controller.measurement.lead_learner.calibrated("high")  # loss numbers only
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/reset_calibration", "entry_id": controller.entry.entry_id}, 2)
    assert msg["success"] and not controller.measurement.lead_learner.calibrated("high")
    assert decision_log(hass, controller).records[-1]["note"] == "Kalibratie te warm gemeten gewist"
