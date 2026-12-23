"""Room settings are one value per room (bouwplan V23, room_settings.py).

The intervention factor, the strategy, Keep learning, House priority, the room power
limit and the room sensors belong to the room: a change on one device goes to every device
in the room, and a device that joins a room with other values takes the room's, with a
notification. Same Bijkeuken as tests/test_room.py: a stage heater with a room sensor and a
setpoint thermostat without one.
"""
from homeassistant.components import persistent_notification
from homeassistant.core import HomeAssistant

from custom_components.virtual_climate_controller.const import DOMAIN

from .test_room import _setup_room


async def test_a_change_on_one_device_goes_to_the_whole_room(hass: HomeAssistant, hass_ws_client):
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    await stage.set_value("intervention", 50)
    assert setpoint.values["intervention"] == 50
    await setpoint.set_value("house_priority", 3)
    assert stage.values["house_priority"] == 3
    await stage.set_keep_learning(False)
    assert setpoint.keep_learning is False
    await setpoint.set_operating_mode("band")
    assert stage.strategy == "band"
    # Not a room setting: stays per device.
    await stage.set_value("room_priority", 2)
    assert setpoint.values["room_priority"] == 0


async def test_a_device_that_joins_takes_the_rooms_values_with_a_notice(hass: HomeAssistant, hass_ws_client, monkeypatch):
    notes = []
    monkeypatch.setattr(persistent_notification, "async_create",
                        lambda hass, message, **kw: notes.append(message))
    _, stage, setpoint = await _setup_room(hass, hass_ws_client, area_names=("Bijkeuken", "Elders"))
    entry2 = setpoint.entry
    await stage.set_value("intervention", 25)
    await setpoint.set_value("intervention", 75)
    assert setpoint.values["intervention"] == 75  # different rooms: independent
    from .test_room import _set_area

    client = await hass_ws_client(hass)
    await _set_area(hass, client, entry2, "Bijkeuken", 10)
    setpoint = hass.data[DOMAIN][entry2.entry_id]
    assert setpoint.values["intervention"] == 25
    assert any("intervention factor 75.0 → 25.0" in n for n in notes), notes


async def test_room_sensors_one_list_per_room_a_device_without_stays_without(hass: HomeAssistant, hass_ws_client):
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    entry1, entry2 = stage.entry, setpoint.entry
    # The thermostat has no sensors of its own: it uses the room's reading and is left alone.
    assert not entry2.options.get("room_sensors")
    # Give it a different list (as the HA Configure dialog would): the room keeps one list.
    hass.states.async_set("sensor.other_room_sensor", "18", {"device_class": "temperature", "unit_of_measurement": "°C"})
    hass.config_entries.async_update_entry(entry2, options={**entry2.options, "room_sensors": [{"entity_id": "sensor.other_room_sensor"}]})
    await hass.async_block_till_done()
    ids = lambda entry: [s["entity_id"] for s in entry.options.get("room_sensors", [])]
    assert ids(entry1) == ids(entry2) == ["sensor.other_room_sensor"]
    # Removing them on one device removes them on the other too.
    hass.config_entries.async_update_entry(entry1, options={**entry1.options, "room_sensors": []})
    await hass.async_block_till_done()
    assert ids(entry1) == ids(entry2) == []


async def test_restoring_a_backup_in_a_room_sets_the_rooms_values(hass: HomeAssistant, hass_ws_client):
    from custom_components.virtual_climate_controller.backup import export_backup, import_backup

    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    await stage.set_value("intervention", 40)
    backup = export_backup(stage)
    await setpoint.set_value("intervention", 10)
    assert stage.values["intervention"] == 10
    await import_backup(hass, stage, backup)
    await hass.async_block_till_done()
    stage = hass.data[DOMAIN][stage.entry.entry_id]
    setpoint = hass.data[DOMAIN][setpoint.entry.entry_id]
    # The restore is the deliberate choice: the reload does not hand the room's old value back.
    assert stage.values["intervention"] == setpoint.values["intervention"] == 40
