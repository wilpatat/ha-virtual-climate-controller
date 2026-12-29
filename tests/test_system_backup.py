"""The whole system in one file: house settings plus every device, export and restore."""
from homeassistant.core import HomeAssistant

from custom_components.virtual_climate_controller.backup import (
    SYSTEM_MAJOR,
    export_backup,
    validate_system,
)
from custom_components.virtual_climate_controller.const import DOMAIN
from custom_components.virtual_climate_controller.house import async_get_house


async def _call(client, payload, msg_id=1):
    await client.send_json({"id": msg_id, **payload})
    msg = await client.receive_json()
    while msg.get("id") != msg_id:
        msg = await client.receive_json()
    return msg


async def test_export_system_carries_the_house_and_every_device(hass: HomeAssistant, controller, hass_ws_client):
    house = await async_get_house(hass)
    house.gas_sensor = "sensor.demo_gas"
    house.boiler = {"flame": "binary_sensor.demo_flame"}
    house.max_power_watts = 5000.0
    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/export_system"})
    assert msg["success"], msg
    backup = msg["result"]["backup"]
    assert backup["system_major"] == SYSTEM_MAJOR
    assert backup["house"]["gas_sensor"] == "sensor.demo_gas"
    assert backup["house"]["boiler"] == {"flame": "binary_sensor.demo_flame"}
    assert "hot_water" not in backup["house"]
    assert [d["heater_entity"] for d in backup["devices"]] == [controller.source]
    assert backup["devices"][0]["backend_kind"] == "stage"
    assert not validate_system(backup)


async def test_import_system_restores_house_and_matching_devices_and_lists_the_rest(
        hass: HomeAssistant, controller, hass_ws_client):
    device = export_backup(controller)
    device["settings"]["target"] = 17.5
    device["settings"]["medium"] = 2.5
    stranger = {**export_backup(controller), "heater_entity": "climate.demo_elsewhere", "name": "Elders"}
    backup = {"system_major": SYSTEM_MAJOR, "domain": DOMAIN, "exported_at": "2026-12-22T00:00:00+00:00",
              "house": {"max_power_watts": 4000.0, "p1_power_sensor": "sensor.demo_p1", "boiler": {}},
              "devices": [{**device, "area_name": None}, {**stranger, "area_name": "Zolder"}]}
    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/import_system", "backup": backup})
    assert msg["success"], msg
    await hass.async_block_till_done()
    assert msg["result"]["restored"] == [controller.name]
    assert msg["result"]["missing"] == [{"name": "Elders", "heater_entity": "climate.demo_elsewhere",
                                         "area_name": "Zolder", "backend_kind": None}]
    ctrl = next(iter(hass.data[DOMAIN].values()))
    assert ctrl.target == 17.5
    assert ctrl.values["medium"] == 2.5
    house = await async_get_house(hass)
    assert house.max_power_watts == 4000.0
    assert house.p1_power_sensor == "sensor.demo_p1"


async def test_import_system_rejects_a_single_device_backup_and_is_admin_only(
        hass: HomeAssistant, controller, hass_ws_client, hass_read_only_access_token):
    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/import_system", "backup": export_backup(controller)})
    assert not msg["success"]
    assert "één apparaat" in msg["error"]["message"]
    viewer = await hass_ws_client(hass, hass_read_only_access_token)
    for kind in ("export_system", "import_system"):
        payload = {"type": f"{DOMAIN}/panel/{kind}"} | ({"backup": {}} if kind == "import_system" else {})
        msg = await _call(viewer, payload)
        assert not msg["success"]


def test_validate_system_names_the_device_with_a_problem():
    bad = {"system_major": SYSTEM_MAJOR, "domain": DOMAIN, "house": {},
           "devices": [{"name": "Kachel", "backup_major": 1, "domain": DOMAIN, "options": {}, "settings": "x"}]}
    errors = validate_system(bad)
    assert errors and all(e.startswith("Kachel:") for e in errors)


async def test_restore_keeps_the_room_of_a_moved_device(hass: HomeAssistant, controller, hass_ws_client):
    from homeassistant.helpers import area_registry as ar, entity_registry as er

    registry = er.async_get(hass)
    entity_id = next(e.entity_id for e in registry.entities.values()
                     if e.platform == DOMAIN and e.domain == "climate")
    areas = ar.async_get(hass)
    bathroom = areas.async_create("Badkamer")
    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/set_area", "entry_id": controller.entry.entry_id,
                              "area_id": bathroom.id})
    assert msg["success"], msg
    await hass.async_block_till_done()
    assert registry.async_get(entity_id)
    ctrl = next(iter(hass.data[DOMAIN].values()))
    assert ctrl.room is not None
    await ctrl.room.set_settings(hass, {"intervention": 15})
    before = ctrl.target

    device = export_backup(ctrl)
    device["settings"]["target"] = 17.5
    device["room"] = {**device["room"], "intervention": 40}
    backup = {"system_major": SYSTEM_MAJOR, "domain": DOMAIN, "exported_at": "2026-12-22T00:00:00+00:00",
              "house": {}, "devices": [{**device, "area_name": "Woonkamer"}]}
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/import_system", "backup": backup}, 2)
    assert msg["success"], msg
    await hass.async_block_till_done()
    assert msg["result"]["kept_room"] == [ctrl.name]
    ctrl = next(iter(hass.data[DOMAIN].values()))
    assert ctrl.room.settings["intervention"] == 15  # the bathroom's own, not the living room's
    assert ctrl.target == before and ctrl.room.target == before  # not the living room's target

    backup["devices"][0]["area_name"] = "badkamer"  # the same room: everything comes back
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/import_system", "backup": backup}, 3)
    await hass.async_block_till_done()
    assert msg["result"]["kept_room"] == []
    ctrl = next(iter(hass.data[DOMAIN].values()))
    assert ctrl.room.settings["intervention"] == 40
    assert ctrl.target == 17.5 and ctrl.room.target == 17.5
