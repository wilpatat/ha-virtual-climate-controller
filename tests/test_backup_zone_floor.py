"""A backup carries all valves of a zone and the floor icon (found by a review on 29 Dec)."""
from custom_components.virtual_climate_controller.backup import export_backup, import_backup, validate_backup

from .test_controller_cv_zone_backend import _setup_cv_zone_entry


async def test_the_backup_of_a_zone_knows_every_valve_and_the_floor_icon(hass, cv_zone_valves):
    ctrl = await _setup_cv_zone_entry(hass)
    data = export_backup(ctrl)
    assert data["zone_entities"] == ctrl.zone_entities and data["floor_heating"] is False
    assert validate_backup(data) == []
    await import_backup(hass, ctrl, {**data, "floor_heating": True})
    await hass.async_block_till_done()
    restored = hass.data["virtual_climate_controller"][ctrl.entry.entry_id]
    assert restored.floor_heating is True and restored.zone_entities == data["zone_entities"]


async def test_a_bad_valve_list_or_learned_power_is_refused(hass, cv_zone_valves):
    ctrl = await _setup_cv_zone_entry(hass)
    data = export_backup(ctrl)
    assert validate_backup({**data, "zone_entities": ["sensor.x"]})
    assert validate_backup({**data, "settings": {**data["settings"], "learned_power": {"watts": "veel"}}})
