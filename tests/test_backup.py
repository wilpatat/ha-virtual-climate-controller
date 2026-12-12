"""Export/import of settings and learned data: validation and restore."""
from homeassistant.core import HomeAssistant

from custom_components.virtual_climate_controller.backup import (
    BACKUP_MAJOR,
    export_backup,
    validate_backup,
)
from custom_components.virtual_climate_controller.const import DOMAIN
from custom_components.virtual_climate_controller.panel_ws import decision_log


async def _call(client, payload, msg_id=1):
    await client.send_json({"id": msg_id, **payload})
    msg = await client.receive_json()
    while msg.get("id") != msg_id:
        msg = await client.receive_json()
    return msg


def test_export_shape(controller):
    backup = export_backup(controller)
    assert backup["backup_major"] == BACKUP_MAJOR
    assert backup["domain"] == DOMAIN
    assert backup["heater_entity"] == controller.source
    assert backup["settings"]["target"] == controller.target
    assert backup["settings"]["medium"] == controller.values["medium"]
    assert backup["options"]["room_sensors"] == [{"entity_id": "sensor.test_room"}]
    assert not validate_backup(backup)


def test_validate_rejects_wrong_domain_and_version():
    assert validate_backup("not a dict")
    assert validate_backup({"backup_major": 99, "domain": DOMAIN})
    assert validate_backup({"backup_major": BACKUP_MAJOR, "domain": "something_else"})


def test_validate_rejects_bad_settings(controller):
    backup = export_backup(controller)
    backup["settings"]["mode"] = "nope"
    errors = validate_backup(backup)
    assert any("modus" in e for e in errors)


def test_validate_rejects_bad_room_sensor(controller):
    backup = export_backup(controller)
    backup["options"]["room_sensors"] = [{"entity_id": "light.not_a_sensor"}]
    errors = validate_backup(backup)
    assert any("kamersensor" in e for e in errors)


async def test_ws_export_admin_only(hass: HomeAssistant, controller, hass_ws_client, hass_read_only_access_token):
    viewer = await hass_ws_client(hass, hass_read_only_access_token)
    msg = await _call(viewer, {"type": f"{DOMAIN}/panel/export_settings", "entry_id": controller.entry.entry_id})
    assert not msg["success"] and msg["error"]["code"] == "unauthorized"
    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/export_settings", "entry_id": controller.entry.entry_id}, 2)
    assert msg["success"]
    assert msg["result"]["backup"]["domain"] == DOMAIN


async def test_ws_import_restores_and_reloads(hass: HomeAssistant, controller, hass_ws_client):
    hass.states.async_set("sensor.kamer", "19.0", {"device_class": "temperature", "unit_of_measurement": "°C"})
    entry_id = controller.entry.entry_id
    backup = export_backup(controller)
    backup["settings"]["target"] = 23.5
    backup["settings"]["medium"] = 1.0
    backup["options"]["room_sensors"] = [{"entity_id": "sensor.kamer"}]

    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/import_settings", "entry_id": entry_id, "backup": backup})
    assert msg["success"]
    await hass.async_block_till_done()

    new_ctrl = hass.data[DOMAIN][entry_id]
    assert new_ctrl.target == 23.5
    assert new_ctrl.values["medium"] == 1.0
    assert new_ctrl.entry.options["room_sensors"] == [{"entity_id": "sensor.kamer"}]
    notes = [r.get("note") for r in decision_log(hass, new_ctrl).records]
    assert any(n and "herladen" in n for n in notes)


async def test_ws_import_rejects_invalid_backup(hass: HomeAssistant, controller, hass_ws_client):
    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/import_settings", "entry_id": controller.entry.entry_id,
                              "backup": {"backup_major": 1, "domain": DOMAIN}})
    assert not msg["success"] and msg["error"]["code"] == "invalid_format"
    assert controller.target == 21.0  # untouched (the physical heater's initial setpoint)


async def test_ws_import_admin_only(hass: HomeAssistant, controller, hass_ws_client, hass_read_only_access_token):
    backup = export_backup(controller)
    viewer = await hass_ws_client(hass, hass_read_only_access_token)
    msg = await _call(viewer, {"type": f"{DOMAIN}/panel/import_settings", "entry_id": controller.entry.entry_id,
                               "backup": backup})
    assert not msg["success"] and msg["error"]["code"] == "unauthorized"


async def test_import_without_options_change_still_reloads(hass: HomeAssistant, controller, hass_ws_client):
    """No new room/outdoor sources: the reload is explicit, not via the options listener."""
    entry_id = controller.entry.entry_id
    backup = export_backup(controller)
    backup["settings"]["target"] = 24.0

    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/import_settings", "entry_id": entry_id, "backup": backup})
    assert msg["success"]
    await hass.async_block_till_done()

    new_ctrl = hass.data[DOMAIN][entry_id]
    assert new_ctrl.target == 24.0
