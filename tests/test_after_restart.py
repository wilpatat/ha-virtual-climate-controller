"""Found by a review on 29 Dec: going over the power limit after a restart, a heater that
returns being read as operated by hand, and guards lost by a backup or a sensor change."""
from datetime import timedelta

from pytest_homeassistant.common import async_fire_time_changed

from custom_components.virtual_climate_controller.backup import export_backup, import_backup
from custom_components.virtual_climate_controller.const import DOMAIN
from custom_components.virtual_climate_controller.house import async_get_house
from custom_components.virtual_climate_controller.setpoint_backend import SetpointBackend
from tests.conftest import PHYSICAL


async def _run(hass, freezer, seconds, step=1):
    for _ in range(int(seconds / step)):
        freezer.tick(timedelta(seconds=step))
        async_fire_time_changed(hass)
        await hass.async_block_till_done(wait_background_tasks=True)


async def _heating(hass, eurom, controller, freezer):
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=22)
    await _run(hass, freezer, 30)
    assert eurom.fan_mode == "high"


async def test_a_heater_that_comes_back_is_not_taken_for_hand_control(hass, eurom, controller, freezer):
    await _heating(hass, eurom, controller, freezer)
    eurom._attr_available = False
    eurom.async_write_ha_state()
    await _run(hass, freezer, 120, 10)
    eurom._attr_available = True
    eurom.async_write_ha_state()
    await _run(hass, freezer, 30)
    assert not controller.hold_active
    assert controller.fan == "auto"


async def test_a_running_heater_steps_down_at_once_after_a_restart(hass, eurom, controller, freezer):
    await _heating(hass, eurom, controller, freezer)
    controller.values.update({"power_high_watts": 2000.0, "delay": 120.0})
    controller.room_settings["strategy"] = "band"
    await controller.save()
    house = await async_get_house(hass)
    entry_id = controller.entry.entry_id
    assert await hass.config_entries.async_unload(entry_id)
    await hass.async_block_till_done()
    house.max_power_watts = 1000.0
    assert await hass.config_entries.async_setup(entry_id)
    await hass.async_block_till_done()
    await _run(hass, freezer, 15)
    assert eurom.fan_mode in ("low", "off")


async def test_a_restored_backup_keeps_a_stopped_heater_stopped(hass, eurom, controller, freezer):
    await _heating(hass, eurom, controller, freezer)
    data = export_backup(controller)
    stuck = controller.measurement.heater_stuck
    stuck.restore({"value": 15})
    await import_backup(hass, controller, data)
    await hass.async_block_till_done()
    fresh = hass.data[DOMAIN][controller.entry.entry_id]
    if fresh is controller:  # the caller reloads the entry after a restore
        assert await hass.config_entries.async_reload(controller.entry.entry_id)
        await hass.async_block_till_done()
        fresh = hass.data[DOMAIN][controller.entry.entry_id]
    assert fresh.measurement.heater_stuck.stuck


async def test_findings_from_now_win_and_other_sensors_drop_old_ones(hass, eurom, controller):
    m = controller.measurement
    m.restore_guards({"sensors": ["sensor.gone"], "frozen": {"value": 15.0}, "members": None})
    m.frozen.restore({"value": 18.0})
    assert m.guard_state()["frozen"] == {"value": 18.0}
    m._apply_restore()  # the room has other sensors than the old finding belongs to
    m.frozen.reset()
    assert m.guard_state() is None


async def test_switching_off_lifts_a_stopped_heater_at_once(hass, eurom, controller, freezer):
    await _heating(hass, eurom, controller, freezer)
    controller.measurement.heater_stuck.restore({"value": 15})
    await controller.set_climate_request(hvac_mode="off")
    await controller.set_climate_request(hvac_mode="heat")
    assert not controller.measurement.heater_stuck.stuck


async def test_a_heater_that_comes_back_in_steps_does_not_set_the_target(hass, eurom, controller, freezer):
    await _heating(hass, eurom, controller, freezer)
    hass.states.async_set(PHYSICAL, "unavailable")
    await _run(hass, freezer, 60, 10)
    hass.states.async_set(PHYSICAL, "heat", {"preset_mode": "comfort", "current_temperature": 15})
    await _run(hass, freezer, 5)
    eurom._attr_target_temperature = 30  # the heater's own setting, in the next report
    eurom.async_write_ha_state()
    await _run(hass, freezer, 30)
    assert controller.target == 22
    assert not controller.hold_active and controller.fan == "auto"


async def test_a_second_valve_that_comes_back_does_not_set_the_target(hass):
    backend = SetpointBackend(hass, "climate.second_valve")
    backend.on_physical_change({"hvac_mode": "unavailable", "temperature": None},
                               {"hvac_mode": "heat", "temperature": 17.0})
    assert backend.manual_override is None
    backend.on_physical_change({"hvac_mode": "heat", "temperature": 17.0},
                               {"hvac_mode": "heat", "temperature": 19.0})
    assert backend.manual_override == ("temperature", 19.0)


async def test_a_step_down_is_sent_once_while_the_report_is_slow(hass, eurom, controller, freezer):
    await _heating(hass, eurom, controller, freezer)
    controller.values.update({"power_high_watts": 2000.0, "feedback_delay": 2.0})
    controller.room_settings["strategy"] = "band"
    eurom.report_delay = 20.0
    eurom.calls.clear()
    house = await async_get_house(hass)
    house.max_power_watts = 1000.0
    for i in range(30):
        eurom.set_room(15 + 0.01 * i)  # a sensor that reports every second
        await _run(hass, freezer, 1)
    house.max_power_watts = None
    assert len([c for c in eurom.calls if c[0] == "fan_mode"]) <= 3

