"""Export/import of settings and learned data: validation and restore."""
import pytest
from homeassistant.core import HomeAssistant

from custom_components.virtual_climate_controller.backup import (
    BACKUP_MAJOR,
    LEGACY_DOMAINS,
    export_backup,
    validate_backup,
)
from custom_components.virtual_climate_controller.const import DOMAIN
from custom_components.virtual_climate_controller.house import async_get_house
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
    # The room settings travel as their own block (room_settings.py), apart from "settings".
    assert backup["room"]["room_sensors"] == [{"entity_id": "sensor.test_room", "include": True, "weight": 1.0, "correction": 0.0}]
    assert backup["room"]["strategy"] == "learning" and backup["room"]["intervention"] == 0.0
    assert "intervention" not in backup["settings"] and "strategy" not in backup["settings"]
    assert backup["house"] == {"outdoor_weather": None, "outdoor_sensor": None}  # fase 4d: no House set up yet
    assert not validate_backup(backup)


def test_validate_rejects_wrong_domain_and_version():
    assert validate_backup("not a dict")
    assert validate_backup({"backup_major": 99, "domain": DOMAIN})
    assert validate_backup({"backup_major": BACKUP_MAJOR, "domain": "something_else"})


def test_validate_accepts_legacy_domain(controller):
    """A backup exported before the domain rename still imports."""
    backup = export_backup(controller)
    assert LEGACY_DOMAINS, "nothing to test the legacy path against"
    backup["domain"] = LEGACY_DOMAINS[0]
    assert not validate_backup(backup)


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
    backup["room"]["room_sensors"] = [{"entity_id": "sensor.kamer"}]

    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/import_settings", "entry_id": entry_id, "backup": backup})
    assert msg["success"]
    await hass.async_block_till_done()

    new_ctrl = hass.data[DOMAIN][entry_id]
    assert new_ctrl.target == 23.5
    assert new_ctrl.values["medium"] == 1.0
    assert [s["entity_id"] for s in new_ctrl.room_settings["room_sensors"]] == ["sensor.kamer"]
    assert "room_sensors" not in new_ctrl.entry.options  # a room setting, not an option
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


async def test_import_restores_learned_data_across_the_reload(hass: HomeAssistant, controller, hass_ws_client):
    """A real-world case: restoring a backup with learned data into a fresh heater.

    The import writes the learn store, then reloads the entry with no options
    change (the explicit-reload branch above). Unloading the old controller
    used to fire-and-forget its own save_learning(), which could land after
    the restore's write and overwrite it with the old, pre-restore (empty)
    data before the reloaded controller read it back.
    """
    entry_id = controller.entry.entry_id
    backup = export_backup(controller)
    backup["settings"]["target"] = 24.0
    backup["learned"] = {
        "sums": {"0": [8.594042260097417, 24.21974234609558], "2": [20.770384551621294, 61.79079460148514]},
        "samples": 78,
        "since": {"0": 9511.5, "2": 91723.5},
        "heater_lead": {"lead": -0.39, "stage": "medium", "at": "2026-12-12T10:44:05.752108+00:00"},
        "lead_learned": {
            "medium": [0.148, 1.8],
            "high": [0.1, 0.3],
            "_meta": {"medium": {"at": "2026-12-12T03:38:24.270311+00:00", "sensors": ["sensor.kamer"]}},
        },
    }

    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/import_settings", "entry_id": entry_id, "backup": backup})
    assert msg["success"]
    await hass.async_block_till_done()

    new_ctrl = hass.data[DOMAIN][entry_id]
    assert new_ctrl.learner.samples == 78
    assert new_ctrl.learner.sums["0"] == [8.594042260097417, 24.21974234609558]
    assert new_ctrl.measurement.lead_learner.learned["medium"] == [0.148, 1.8]


async def test_import_restores_the_house_setting(hass: HomeAssistant, controller, hass_ws_client):
    """Fase 4d: the house-wide outdoor fallback round-trips through a
    device's own backup too, same as the room's shared learner above."""
    entry_id = controller.entry.entry_id
    backup = export_backup(controller)
    backup["house"] = {"outdoor_weather": "weather.buienradar", "outdoor_sensor": None}

    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/import_settings", "entry_id": entry_id, "backup": backup})
    assert msg["success"]
    await hass.async_block_till_done()

    house = await async_get_house(hass)
    assert house.outdoor_weather == "weather.buienradar"


@pytest.mark.parametrize("brought", ["weather.elsewhere", None])
async def test_import_keeps_a_working_outdoor_source_when_the_backup_has_none_that_exists(
        hass: HomeAssistant, controller, hass_ws_client, brought):
    """28 Dec: restoring a heater backup of another house left the whole house without an outdoor temperature."""
    hass.states.async_set("weather.home", "cloudy", {"temperature": 5.0})
    house = await async_get_house(hass)
    house.outdoor_weather, house.outdoor_sensor = "weather.home", None
    backup = export_backup(controller)
    backup["house"] = {"outdoor_weather": brought, "outdoor_sensor": None}

    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/import_settings", "entry_id": controller.entry.entry_id,
                              "backup": backup})
    assert msg["success"]
    await hass.async_block_till_done()
    assert (await async_get_house(hass)).outdoor_weather == "weather.home"


def test_validate_rejects_bad_house_outdoor(controller):
    backup = export_backup(controller)
    backup["house"] = {"outdoor_weather": "not_a_weather_entity"}
    assert validate_backup(backup)


async def test_import_persists_the_rooms_shared_learner_to_its_own_store(hass: HomeAssistant, hass_ws_client):
    """Without this, the room's separate Store (room.py) keeps its old value
    until the next periodic save - a restart right after an import would
    silently undo it. See backup.py's import_backup."""
    from .test_room import _setup_room

    _eurom, stage, _setpoint = await _setup_room(hass, hass_ws_client)
    entry_id = stage.entry.entry_id
    backup = export_backup(stage)
    backup["learned"] = {"sums": {"0": [1.0, 2.0]}, "samples": 5, "since": {"0": 100.0}}

    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/import_settings", "entry_id": entry_id, "backup": backup})
    assert msg["success"]
    await hass.async_block_till_done()

    new_ctrl = hass.data[DOMAIN][entry_id]
    stored = await new_ctrl.room._store.async_load()
    assert stored["samples"] == 5


async def test_import_that_changes_the_sensors_answers_success(hass: HomeAssistant, controller, hass_ws_client):
    """A backup with other room sensors reloads the heater while the command finishes: the
    answer must still be a success, not "Heater not found"."""
    hass.states.async_set("sensor.demo_other_room", "19.0", {"device_class": "temperature", "unit_of_measurement": "°C"})
    backup = export_backup(controller)
    backup["room"]["room_sensors"] = [{"entity_id": "sensor.demo_other_room"}]
    admin = await hass_ws_client(hass)
    msg = await _call(admin, {"type": f"{DOMAIN}/panel/import_settings", "entry_id": controller.entry.entry_id,
                              "backup": backup})
    assert msg["success"], msg
    await hass.async_block_till_done()
    new_ctrl = hass.data[DOMAIN][controller.entry.entry_id]
    assert [s["entity_id"] for s in new_ctrl.room_settings["room_sensors"]] == ["sensor.demo_other_room"]
