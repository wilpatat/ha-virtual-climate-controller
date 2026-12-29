"""Zone, backup and wizard points from a review on 29 Dec."""
from custom_components.virtual_climate_controller.backup import export_backup, export_system, import_backup, import_system
from custom_components.virtual_climate_controller.const import DOMAIN

from .test_controller_cv_zone_backend import _setup_cv_zone_entry


async def _passthrough_zone(hass):
    ctrl = await _setup_cv_zone_entry(hass)
    ctrl.mode = "auto"
    ctrl.target = 19
    await ctrl.set_power_control(False)
    await hass.async_block_till_done()
    return ctrl


async def test_passthrough_takes_a_change_on_any_valve_but_no_old_news(hass, cv_zone_valves):
    ctrl = await _passthrough_zone(hass)
    first, second = ctrl.zone_entities
    attributes = dict(hass.states.get(first).attributes)
    hass.states.async_set(second, "heat", {**hass.states.get(second).attributes, "temperature": 25})
    await hass.async_block_till_done()
    assert ctrl.target == 25
    hass.states.async_set(first, "unavailable")
    await hass.async_block_till_done()
    hass.states.async_set(first, "heat", {**attributes, "temperature": 12})  # back with an old target
    await hass.async_block_till_done()
    hass.states.async_set(first, "heat", {**attributes, "temperature": 12, "current_temperature": 20})
    await hass.async_block_till_done()
    assert ctrl.target == 25


async def test_the_notice_and_health_check_name_the_valve_that_is_gone(hass, cv_zone_valves):
    ctrl = await _setup_cv_zone_entry(hass)
    second = ctrl.zone_entities[1]
    hass.states.async_set(second, "unavailable", {"friendly_name": "Kraan bij het raam"})
    await hass.async_block_till_done()
    assert ctrl.unreachable_valves() == ["Kraan bij het raam"]
    assert ctrl.available and ctrl._fault_notice
    from custom_components.virtual_climate_controller.health_check import _device
    device = _device(hass, ctrl)
    assert device["available"] is False and "Kraan bij het raam" in device["name"]


async def test_a_restore_keeps_a_manual_off_and_finds_a_reordered_zone(hass, cv_zone_valves):
    ctrl = await _setup_cv_zone_entry(hass)
    await ctrl.set_fan("off")
    data = export_backup(ctrl)
    await import_backup(hass, ctrl, data)
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][ctrl.entry.entry_id]
    assert ctrl.fan == "off"
    system = await export_system(hass)
    system["devices"][0]["heater_entity"] = ctrl.zone_entities[1]
    result = await import_system(hass, system)
    assert result["missing"] == [] and len(result["restored"]) == 1
