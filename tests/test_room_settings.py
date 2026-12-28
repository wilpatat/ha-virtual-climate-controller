"""Room settings are kept by the room, once (bouwplan V23-V25, room_settings.py).

The intervention factor, the strategy, Keep learning, House priority, the room power limit
and the room sensors belong to the room: stored once, in the room's own Store, never as a
copy per device. A device without an area is a room of one and keeps them itself. Same
Bijkeuken as tests/test_room.py: a stage heater with a room sensor and a setpoint thermostat
without one.
"""
import pytest
from homeassistant.components import persistent_notification
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import entity_registry as er

from custom_components.virtual_climate_controller.backup import export_backup, import_backup
from custom_components.virtual_climate_controller.const import DOMAIN
from custom_components.virtual_climate_controller.room_settings import ROOM_KEYS

from .conftest import ROOM_SENSOR
from .test_room import _call, _set_area, _setup_room


def _device_store(hass_storage, ctrl):
    return hass_storage.get(f"{DOMAIN}_{ctrl.entry.entry_id}", {}).get("data", {})


def _room_store(hass_storage, room):
    return hass_storage.get(f"{DOMAIN}_room_{room.area_id}_settings", {}).get("data", {})


async def test_the_room_keeps_one_value_and_the_devices_no_copy(hass: HomeAssistant, hass_ws_client, hass_storage):
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    room = stage.room
    await stage.set_value("intervention", 50)
    await setpoint.set_value("house_priority", 3)
    await stage.set_keep_learning(False)
    await setpoint.set_operating_mode("band")
    await hass.async_block_till_done()
    for ctrl in (stage, setpoint):
        assert ctrl.room_settings is room.settings
        assert ctrl.intervention == 0.5 and ctrl.keep_learning is False and ctrl.strategy == "band"
        assert "intervention" not in ctrl.values and "house_priority" not in ctrl.values
        assert not set(ROOM_KEYS) & set(_device_store(hass_storage, ctrl)), ctrl.name
    stored = _room_store(hass_storage, room)
    assert stored["intervention"] == 50 and stored["house_priority"] == 3
    assert stored["keep_learning"] is False and stored["strategy"] == "band"
    assert [s["entity_id"] for s in stored["room_sensors"]] == [ROOM_SENSOR]
    # Not a room setting: stays per device.
    await stage.set_value("room_priority", 2)
    assert setpoint.values["room_priority"] == 0


async def test_old_room_sensors_leave_the_entry_options(hass: HomeAssistant, hass_ws_client):
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    assert "room_sensors" not in stage.entry.options
    assert [s["entity_id"] for s in stage.room.settings["room_sensors"]] == [ROOM_SENSOR]
    # Every member measures with the room's one list.
    assert [s.entity_id for s in setpoint.measurement.group] == [ROOM_SENSOR]


async def test_a_device_that_joins_takes_the_rooms_values_with_a_notice(hass: HomeAssistant, hass_ws_client, hass_storage, monkeypatch):
    notes = []
    monkeypatch.setattr(persistent_notification, "async_create",
                        lambda hass, message, **kw: notes.append(message))
    _, stage, setpoint = await _setup_room(hass, hass_ws_client, area_names=("Bijkeuken", "Elders"))
    entry2 = setpoint.entry
    await stage.set_value("intervention", 25)
    await setpoint.set_value("intervention", 75)
    assert setpoint.intervention == 0.75  # different rooms: independent

    client = await hass_ws_client(hass)
    await _set_area(hass, client, entry2, "Bijkeuken", 10)
    setpoint = hass.data[DOMAIN][entry2.entry_id]
    assert setpoint.room is stage.room and setpoint.intervention == 0.25
    # Moved between two rooms: no notice for a deliberate move.
    assert not any("75.0 → 25.0" in n for n in notes), notes


async def test_a_room_of_one_that_joins_gets_a_notice_and_drops_its_copy(hass: HomeAssistant, hass_ws_client, hass_storage, monkeypatch):
    notes = []
    monkeypatch.setattr(persistent_notification, "async_create",
                        lambda hass, message, **kw: notes.append(message))
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": f"{DOMAIN}/panel/set_area", "entry_id": setpoint.entry.entry_id,
                               "area_id": None}, 20)
    assert msg["success"]
    await hass.async_block_till_done()
    # Out of the room: a room of one, keeping the room's values itself.
    assert setpoint.room is None
    assert [s["entity_id"] for s in setpoint.room_settings["room_sensors"]] == [ROOM_SENSOR]
    assert "intervention" in _device_store(hass_storage, setpoint)
    await setpoint.set_value("intervention", 60)
    assert stage.intervention == 0.0

    await _set_area(hass, client, setpoint.entry, "Bijkeuken", 21)
    assert setpoint.room is stage.room and setpoint.intervention == 0.0
    assert any("intervention factor 60.0 → 0.0" in n for n in notes), notes
    assert not set(ROOM_KEYS) & set(_device_store(hass_storage, setpoint))


async def test_room_sensors_change_without_a_reload(hass: HomeAssistant, hass_ws_client):
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    hass.states.async_set("sensor.demo_other", "18", {"device_class": "temperature", "unit_of_measurement": "°C"})
    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": f"{DOMAIN}/panel/set_room_setting", "area_id": stage.room.area_id,
                               "key": "room_sensors", "value": [{"entity_id": "sensor.demo_other", "weight": 2}]}, 30)
    assert msg["success"], msg
    await hass.async_block_till_done()
    assert hass.data[DOMAIN][stage.entry.entry_id] is stage  # no reload
    for ctrl in (stage, setpoint):
        assert [s.entity_id for s in ctrl.measurement.group] == ["sensor.demo_other"]
    assert msg["result"]["room"]["settings"]["room_sensors"][0]["weight"] == 2.0
    assert stage.room_temperature == 18
    # The HA Configure dialog changes the same one list.
    result = await hass.config_entries.options.async_init(setpoint.entry.entry_id)
    result = await hass.config_entries.options.async_configure(result["flow_id"], {"room_sensors": []})
    await hass.async_block_till_done()
    assert stage.room.settings["room_sensors"] == [] and "room_sensors" not in setpoint.entry.options


async def test_ws_set_room_setting_checks_and_is_admin_only(hass: HomeAssistant, hass_ws_client, hass_read_only_access_token):
    _, stage, _setpoint = await _setup_room(hass, hass_ws_client)
    viewer = await hass_ws_client(hass, hass_read_only_access_token)
    msg = await _call(viewer, {"type": f"{DOMAIN}/panel/set_room_setting", "entry_id": stage.entry.entry_id,
                               "key": "intervention", "value": 40}, 40)
    assert not msg["success"] and msg["error"]["code"] == "unauthorized"
    admin = await hass_ws_client(hass)
    bad = await _call(admin, {"type": f"{DOMAIN}/panel/set_room_setting", "entry_id": stage.entry.entry_id,
                              "key": "intervention", "value": 400}, 41)
    assert not bad["success"]
    ok = await _call(admin, {"type": f"{DOMAIN}/panel/set_room_setting", "entry_id": stage.entry.entry_id,
                             "key": "strategy", "value": "band"}, 42)
    assert ok["success"] and stage.room.settings["strategy"] == "band"
    missing = await _call(admin, {"type": f"{DOMAIN}/panel/set_room_setting", "area_id": "nope",
                                  "key": "strategy", "value": "band"}, 43)
    assert not missing["success"] and missing["error"]["code"] == "not_found"


async def test_the_room_settings_survive_a_reload(hass: HomeAssistant, hass_ws_client):
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    await stage.set_value("room_max_power_watts", 2500)
    for entry in (stage.entry, setpoint.entry):
        assert await hass.config_entries.async_reload(entry.entry_id)
        await hass.async_block_till_done()
    stage = hass.data[DOMAIN][stage.entry.entry_id]
    assert stage.room.max_power_watts == 2500
    assert [s.entity_id for s in stage.measurement.group] == [ROOM_SENSOR]


async def test_restoring_a_backup_asks_about_the_room(hass: HomeAssistant, hass_ws_client):
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    await stage.set_value("intervention", 40)
    backup = export_backup(stage)
    assert backup["room"]["intervention"] == 40
    await setpoint.set_value("intervention", 10)
    # room=False: the room keeps its own values.
    await import_backup(hass, stage, backup, room=False)
    await hass.async_block_till_done()
    stage = hass.data[DOMAIN][stage.entry.entry_id]
    assert stage.room.settings["intervention"] == 10
    # room=True (the default): the backup's room settings become the room's.
    await import_backup(hass, stage, backup)
    await hass.async_block_till_done()
    stage = hass.data[DOMAIN][stage.entry.entry_id]
    setpoint = hass.data[DOMAIN][setpoint.entry.entry_id]
    assert stage.room.settings["intervention"] == 40 and setpoint.intervention == 0.4


async def test_an_older_backup_restores_its_room_settings(hass: HomeAssistant, hass_ws_client):
    """A backup from before 0.10 has the room settings in "settings" and "options"."""
    _, stage, _setpoint = await _setup_room(hass, hass_ws_client)
    backup = export_backup(stage)
    room = backup.pop("room")
    backup["settings"].update({"intervention": 35.0, "strategy": "band", "keep_learning": room["keep_learning"]})
    backup["options"] = {"room_sensors": [{"entity_id": ROOM_SENSOR}]}
    await import_backup(hass, stage, backup)
    await hass.async_block_till_done()
    stage = hass.data[DOMAIN][stage.entry.entry_id]
    assert stage.room.settings["intervention"] == 35 and stage.room.settings["strategy"] == "band"


async def test_the_set_room_setting_action(hass: HomeAssistant, hass_ws_client):
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    await hass.services.async_call(DOMAIN, "set_room_setting", {
        "area_id": stage.room.area_id, "setting": "intervention", "value": 30}, blocking=True)
    assert setpoint.intervention == 0.3
    climate = next(e.entity_id for e in er.async_entries_for_config_entry(er.async_get(hass), setpoint.entry.entry_id)
                   if e.domain == "climate")
    await hass.services.async_call(DOMAIN, "set_room_setting", {
        "entity_id": climate, "setting": "keep_learning", "value": "off"}, blocking=True)
    assert stage.keep_learning is False
    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(DOMAIN, "set_room_setting", {
            "area_id": stage.room.area_id, "setting": "strategy", "value": "nonsense"}, blocking=True)
    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(DOMAIN, "set_room_setting", {
            "area_id": "nope", "setting": "intervention", "value": 10}, blocking=True)


async def test_after_the_update_the_first_member_speaks_with_a_notice(hass: HomeAssistant, hass_ws_client, monkeypatch):
    """0.10.0b2 stored these settings on every device. The room's own store does not exist
    yet: the first member that stored any gives the room its values, one notice lists where
    the others differed, and every member's copy goes."""
    from custom_components.virtual_climate_controller import room_settings as rs
    from custom_components.virtual_climate_controller.room import Room

    notes = []
    monkeypatch.setattr(persistent_notification, "async_create",
                        lambda hass, message, **kw: notes.append(message))
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    room = Room(stage.room.area_id)  # as right after the update: no stored room settings
    for ctrl, value in ((stage, 20.0), (setpoint, 70.0)):
        ctrl._own_room = {**rs.defaults(), "intervention": value}
        ctrl._room_settings_pending = True
        room.add(ctrl)
    await room.adopt_settings(hass)
    assert room.settings["intervention"] == 20 and setpoint.intervention == 0.2
    assert len(notes) == 1 and "taken from Virtual Eurom" in notes[0]
    assert "Virtual CV thermostaat: intervention factor 70.0 → 20.0" in notes[0]
    assert not stage._room_settings_pending and not setpoint._room_settings_pending


async def test_a_device_still_starting_does_not_join_with_defaults(hass: HomeAssistant, hass_ws_client, monkeypatch):
    """Found in the live check (2026-12-23): devices start side by side after a restart. A
    room sync of one device took in another that was still loading, with default settings,
    and its own stored "band" was then lost without a notice. Only a started device joins."""
    from custom_components.virtual_climate_controller import _sync_rooms
    from custom_components.virtual_climate_controller import room_settings as rs

    notes = []
    monkeypatch.setattr(persistent_notification, "async_create",
                        lambda hass, message, **kw: notes.append(message))
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    room = stage.room
    room.remove(setpoint)
    setpoint.started = False  # as while its start() still runs
    setpoint._own_room = {**rs.defaults(), "strategy": "band"}
    setpoint._room_settings_pending = True
    await _sync_rooms(hass)
    assert setpoint.room is None and setpoint not in room.members
    setpoint.started = True  # its own start() is done: its own sync runs
    await _sync_rooms(hass)
    assert setpoint.room is room and room.settings["strategy"] == "learning"
    assert any("Virtual CV thermostaat: strategy band → learning" in n for n in notes), notes


async def test_two_room_syncs_at_once_keep_a_devices_own_values(hass: HomeAssistant, hass_ws_client, monkeypatch):
    """Also from the live check: two syncs at once (two devices starting) interleaved, and the
    second copied the room's not-yet-adopted defaults over a member's own stored values."""
    import asyncio

    from custom_components.virtual_climate_controller import _sync_rooms
    from custom_components.virtual_climate_controller import room_settings as rs
    from custom_components.virtual_climate_controller.room import Room

    notes = []
    monkeypatch.setattr(persistent_notification, "async_create",
                        lambda hass, message, **kw: notes.append(message))
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    area_id = stage.room.area_id
    await stage.room._settings_store.async_remove()
    fresh = Room(area_id)  # as right after the update: nothing stored for the room yet
    for ctrl, values in ((stage, {"house_priority": 9.0, "room_max_power_watts": 4200.0}),
                         (setpoint, {"strategy": "band", "house_priority": 9.0, "room_max_power_watts": 3000.0})):
        ctrl._own_room = {**rs.defaults(), **values}
        ctrl._room_settings_pending = True
        fresh.add(ctrl)
    hass.data[f"{DOMAIN}_rooms"] = {area_id: fresh}
    await asyncio.gather(_sync_rooms(hass), _sync_rooms(hass))
    assert fresh.settings["room_max_power_watts"] == 4200 and fresh.settings["strategy"] == "learning"
    assert any("strategy band → learning" in n and "room power limit 3000.0 → 4200.0" in n for n in notes), notes
