"""Radiators without a valve, kept per HA room in the house settings (option A, 2026-12-25)."""
import pytest

from custom_components.virtual_climate_controller.backup import SYSTEM_MAJOR, validate_system
from custom_components.virtual_climate_controller.const import DOMAIN
from custom_components.virtual_climate_controller.room_settings import radiator_names


def test_radiator_names_strips_and_keeps_order():
    assert radiator_names([" Erker ", "Hal radiator"]) == ["Erker", "Hal radiator"]


def test_radiator_names_rejects_a_string_instead_of_a_list():
    with pytest.raises(ValueError):
        radiator_names("Erker")


def test_radiator_names_rejects_an_empty_name_and_duplicates():
    with pytest.raises(ValueError):
        radiator_names(["  "])
    with pytest.raises(ValueError):
        radiator_names(["Erker", "Erker "])


def test_radiator_names_limits_the_count():
    with pytest.raises(ValueError):
        radiator_names([f"radiator {i}" for i in range(21)])


def test_backup_rejects_radiators_that_are_not_an_object():
    data = {"system_major": SYSTEM_MAJOR, "domain": DOMAIN, "house": {"radiators_no_valve": "Erker"}, "devices": []}
    try:
        problems = validate_system(data)
    except ValueError as err:
        problems = [str(err)]
    assert any("radiators_no_valve" in str(problem) for problem in problems)


async def test_room_with_only_radiators_shows_its_chosen_sensor(hass):
    """Nothing to control there, but the room shows the temperature of the sensor the owner picked."""
    from homeassistant.helpers import area_registry as ar

    from custom_components.virtual_climate_controller.house import async_get_house
    from custom_components.virtual_climate_controller.panel_data import rooms_overview

    area = ar.async_get(hass).async_create("Hal")
    house = await async_get_house(hass)
    house.radiators_no_valve = {area.id: ["Hal radiator"]}
    hass.states.async_set("sensor.hal_temperature", "17.4")

    row = next(r for r in rooms_overview(hass) if r["key"] == area.id)
    assert row["current_temperature"] is None and row["radiator_sensor"] is None

    house.radiator_sensors = {area.id: "sensor.hal_temperature"}
    await house.save(hass)
    row = next(r for r in rooms_overview(hass) if r["key"] == area.id)
    assert (row["current_temperature"], row["radiator_sensor"]) == (17.4, "sensor.hal_temperature")

    hass.states.async_set("sensor.hal_temperature", "unavailable")
    assert next(r for r in rooms_overview(hass) if r["key"] == area.id)["current_temperature"] is None


def test_backup_rejects_radiator_sensors_that_are_not_an_object():
    data = {"system_major": SYSTEM_MAJOR, "domain": DOMAIN, "house": {"radiator_sensors": "sensor.hal"}, "devices": []}
    assert any("radiator_sensors" in str(problem) for problem in validate_system(data))


async def test_saving_radiators_reloads_no_device(hass, hass_ws_client, monkeypatch):
    """A radiator without a valve is display only: saving it must not restart every device."""
    from homeassistant.setup import async_setup_component

    from custom_components.virtual_climate_controller.panel_settings import ws_set_house
    from homeassistant.components import websocket_api

    await async_setup_component(hass, "websocket_api", {})
    websocket_api.async_register_command(hass, ws_set_house)
    hass.data[DOMAIN] = {"some-entry": object()}
    reloaded = []

    async def fake_reload(entry_id):
        reloaded.append(entry_id)

    monkeypatch.setattr(hass.config_entries, "async_reload", fake_reload)
    client = await hass_ws_client(hass)
    for number, change in enumerate(({"radiators_no_valve": {"hal": ["Hal radiator"]}},
                                     {"radiator_sensors": {"hal": "sensor.hal_temperature"}}), start=1):
        await client.send_json({"id": number, "type": f"{DOMAIN}/panel/set_house", **change})
        assert (await client.receive_json())["success"]
    assert reloaded == []
