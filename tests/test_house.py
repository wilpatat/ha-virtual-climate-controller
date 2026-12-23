"""Fase 4d (first piece): one shared outdoor temperature for the house,
used by any device that sets none of its own (measuring.py's Measurement).
"""
from custom_components.virtual_climate_controller.const import DOMAIN
from custom_components.virtual_climate_controller.house import async_get_house

from .test_measuring import _configure, _diag


async def test_a_device_with_no_outdoor_source_uses_the_house(hass, eurom, controller):
    house = await async_get_house(hass)
    house.outdoor_weather = "weather.buienradar"
    hass.states.async_set("weather.buienradar", "cloudy", {"temperature": 7.5})
    await _configure(hass, controller, [])  # no outdoor set on the device itself
    assert float(_diag(hass, "outdoor").state) == 7.5
    assert _diag(hass, "outdoor").attributes["source"] == "weather.buienradar"


async def _with_own_outdoor(hass, controller, **own):
    """An entry as an older version left it: an outdoor source of its own in its options."""
    entry = controller.entry
    hass.config_entries.async_update_entry(entry, options={**entry.options, **own})
    await hass.async_block_till_done()  # the update listener reloads the entry: the migration runs
    return hass.data[DOMAIN][entry.entry_id]


def _notes(hass):
    return [s.attributes.get("message", "") for s in hass.states.async_all("persistent_notification")]


async def test_an_old_own_outdoor_source_becomes_the_houses_when_it_has_none(hass, eurom, controller):
    """Bouwplan V20: every room takes the house's outdoor source. A device's old own source
    is moved to the house when the house has none, so nothing stops working."""
    from homeassistant.components import persistent_notification

    hass.states.async_set("sensor.eigen_buiten", "3.0", {"device_class": "temperature", "unit_of_measurement": "°C"})
    notes = []
    orig = persistent_notification.async_create
    persistent_notification.async_create = lambda hass, message, **kw: notes.append(message)
    try:
        ctrl = await _with_own_outdoor(hass, controller, outdoor_sensor="sensor.eigen_buiten", outdoor_weather=None)
    finally:
        persistent_notification.async_create = orig
    house = await async_get_house(hass)
    assert house.outdoor_sensor == "sensor.eigen_buiten" and house.outdoor_weather is None
    assert "outdoor_sensor" not in ctrl.entry.options and "outdoor_weather" not in ctrl.entry.options
    assert float(_diag(hass, "outdoor").state) == 3.0
    assert len(notes) == 1 and "now the house's outdoor source" in notes[0]


async def test_an_old_own_outdoor_source_that_differs_is_dropped_with_a_notice(hass, eurom, controller):
    from homeassistant.components import persistent_notification

    house = await async_get_house(hass)
    house.outdoor_weather = "weather.buienradar"
    hass.states.async_set("weather.buienradar", "cloudy", {"temperature": 7.5})
    hass.states.async_set("sensor.eigen_buiten", "3.0", {"device_class": "temperature", "unit_of_measurement": "°C"})
    notes = []
    orig = persistent_notification.async_create
    persistent_notification.async_create = lambda hass, message, **kw: notes.append(message)
    try:
        ctrl = await _with_own_outdoor(hass, controller, outdoor_sensor="sensor.eigen_buiten")
    finally:
        persistent_notification.async_create = orig
    assert house.outdoor_weather == "weather.buienradar" and house.outdoor_sensor is None
    assert "outdoor_sensor" not in ctrl.entry.options
    assert float(_diag(hass, "outdoor").state) == 7.5
    assert _diag(hass, "outdoor").attributes["source"] == "weather.buienradar"
    assert len(notes) == 1 and "no longer used" in notes[0]


async def test_without_a_house_outdoor_source_nothing_changes(hass, eurom, controller):
    """No House set up yet, or set to nothing: the device simply has no
    outdoor reading, same as before fase 4d."""
    await _configure(hass, controller, [])
    assert _diag(hass, "outdoor").state == "unknown"


async def test_set_house_websocket_persists_and_reloads(hass, eurom, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/set_house", "outdoor_weather": "weather.knmi"})
    msg = await client.receive_json()
    assert msg["success"]
    assert msg["result"]["outdoor_weather"] == "weather.knmi"

    await client.send_json({"id": 2, "type": f"{DOMAIN}/panel/house"})
    msg = await client.receive_json()
    assert msg["result"]["outdoor_weather"] == "weather.knmi"


async def test_set_house_max_power_watts_websocket_persists_and_reloads(hass, eurom, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/set_house", "max_power_watts": 5750})
    msg = await client.receive_json()
    assert msg["success"]
    assert msg["result"]["max_power_watts"] == 5750

    await client.send_json({"id": 2, "type": f"{DOMAIN}/panel/house"})
    msg = await client.receive_json()
    assert msg["result"]["max_power_watts"] == 5750


async def test_set_house_max_power_watts_back_to_none_clears_the_limit(hass, eurom, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/set_house", "max_power_watts": 5750})
    await client.receive_json()
    await client.send_json({"id": 2, "type": f"{DOMAIN}/panel/set_house", "max_power_watts": None})
    msg = await client.receive_json()
    assert msg["success"]
    assert msg["result"]["max_power_watts"] is None


async def test_set_house_max_power_watts_rejects_a_negative_value(hass, eurom, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/set_house", "max_power_watts": -1})
    msg = await client.receive_json()
    assert not msg["success"]


async def test_set_house_water_meter_sensor_persists_and_can_be_cleared(hass, eurom, controller, hass_ws_client):
    """Bouwplan V2 (2026-12-22): a water meter can be coupled for an exact tapwater
    daily total, and cleared again (empty = VCC counts from the flow sensor itself)."""
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/set_house", "water_meter_sensor": "sensor.watermeter"})
    msg = await client.receive_json()
    assert msg["success"]
    assert msg["result"]["water_meter_sensor"] == "sensor.watermeter"

    await client.send_json({"id": 2, "type": f"{DOMAIN}/panel/house"})
    msg = await client.receive_json()
    assert msg["result"]["water_meter_sensor"] == "sensor.watermeter"

    await client.send_json({"id": 3, "type": f"{DOMAIN}/panel/set_house", "water_meter_sensor": ""})
    msg = await client.receive_json()
    assert msg["result"]["water_meter_sensor"] is None


async def test_set_house_boiler_fields_persist_and_clear_one_at_a_time(hass, eurom, controller, hass_ws_client):
    """Bouwplan stap 4 (2026-12-22): the Ketel panel's entities are stored per field;
    setting one leaves the others alone, and an empty value clears only that field."""
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/set_house",
                            "boiler": {"flame": "binary_sensor.demo_vlam", "modulation": "sensor.demo_modulatie"}})
    msg = await client.receive_json()
    assert msg["success"]
    assert msg["result"]["boiler"] == {"flame": "binary_sensor.demo_vlam", "modulation": "sensor.demo_modulatie"}

    await client.send_json({"id": 2, "type": f"{DOMAIN}/panel/set_house", "boiler": {"flame": ""}})
    msg = await client.receive_json()
    assert msg["result"]["boiler"] == {"modulation": "sensor.demo_modulatie"}

    await client.send_json({"id": 3, "type": f"{DOMAIN}/panel/house"})
    msg = await client.receive_json()
    assert msg["result"]["boiler"] == {"modulation": "sensor.demo_modulatie"}


async def test_set_house_boiler_rejects_an_unknown_field(hass, eurom, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/set_house", "boiler": {"onzin": "sensor.x"}})
    msg = await client.receive_json()
    assert not msg["success"]


async def test_set_house_sat_climate_persists_and_rejects_a_sensor(hass, eurom, controller, hass_ws_client):
    """Bouwplan stap 4 (2026-12-22): the SAT climate entity is a climate.*, nothing else."""
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/set_house", "sat_climate": "climate.demo_sat"})
    msg = await client.receive_json()
    assert msg["result"]["sat_climate"] == "climate.demo_sat"
    await client.send_json({"id": 2, "type": f"{DOMAIN}/panel/set_house", "sat_climate": "sensor.iets"})
    msg = await client.receive_json()
    assert not msg["success"]


async def test_changing_only_the_power_limit_re_evaluates_without_a_reload(hass, eurom, controller, hass_ws_client):
    """Pre-beta review 2026-12-23: a new house limit reloaded every device, so a
    lower limit only took effect after the reload and the next measuring round."""
    from unittest.mock import AsyncMock, patch

    calls = []
    controller.evaluate = AsyncMock(side_effect=lambda: calls.append(1))
    client = await hass_ws_client(hass)
    with patch.object(hass.config_entries, "async_reload", AsyncMock()) as reload:
        await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/set_house", "max_power_watts": 1000})
        msg = await client.receive_json()
        await hass.async_block_till_done()
    assert msg["success"]
    reload.assert_not_called()
    assert calls
