"""Operating mode and manual power moved off the thermostat (0.7.0)."""
from datetime import timedelta

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_fire_time_changed

from custom_components.eurom_virtual_climate.const import CONF_HEATER_ENTITY, DOMAIN

from .conftest import PHYSICAL, VIRTUAL



def _id(hass, key):
    return er.async_get(hass).async_get_entity_id("select", DOMAIN, f"{DOMAIN}_{PHYSICAL}_{key}")


async def _advance(hass: HomeAssistant, freezer, seconds: float) -> None:
    freezer.tick(timedelta(seconds=seconds))
    async_fire_time_changed(hass, dt_util.utcnow())
    await hass.async_block_till_done(wait_background_tasks=True)


async def _select(hass, entity_id, option):
    await hass.services.async_call(
        "select", "select_option", {"entity_id": entity_id, "option": option}, blocking=True
    )
    await hass.async_block_till_done()


async def test_operating_mode_select(hass, eurom, controller):
    MODE = _id(hass, "operating_mode")
    assert hass.states.get(MODE).state == "learning"  # default since 0.8.0
    await _select(hass, MODE, "eco")
    assert controller.preset == "eco" and controller.power_control_enabled
    await _select(hass, MODE, "passthrough")
    assert not controller.power_control_enabled
    await _select(hass, MODE, "band")
    assert controller.preset == "comfort" and controller.power_control_enabled
    assert hass.states.get(MODE).state == "band"
    await _select(hass, MODE, "learning")
    assert controller.strategy == "learning"
    assert hass.states.get(MODE).state == "learning"


async def test_manual_power_expires(hass, eurom, controller, freezer):
    MANUAL = _id(hass, "manual_power")
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _select(hass, MANUAL, "low")
    await _advance(hass, freezer, 11)
    assert eurom.fan_mode == "low"
    assert hass.states.get(MANUAL).attributes["expires"] is not None
    # The thermostat's fan mode shows the manual stage.
    assert hass.states.get(VIRTUAL).attributes["fan_mode"] == "low"

    await _advance(hass, freezer, 120 * 60)
    await _advance(hass, freezer, 11)
    assert controller.fan == "auto"
    assert hass.states.get(MANUAL).state == "auto"
    assert eurom.fan_mode == "high"


async def test_migrates_063_storage(hass, eurom, hass_storage):
    """A 0.6.3 store with Auto, Eco and a fixed fan loads as Heat, Eco, manual stage."""
    entry = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: PHYSICAL},
                            title="Virtual Eurom", entry_id="old063")
    entry.add_to_hass(hass)
    hass_storage[f"eurom_virtual_climate_{entry.entry_id}"] = {
        "version": 1, "key": f"eurom_virtual_climate_{entry.entry_id}",
        "data": {"target": 18, "mode": "auto", "preset": "eco", "fan": "low", "log_level": "basis",
                 "power_control_enabled": True, "physical_override_enabled": True,
                 "medium": 0.5, "high": 1.5, "hysteresis": 0.5, "delay": 10.0,
                 "max_overshoot": 2.0, "feedback_delay": 2.0},
    }
    registry = er.async_get(hass)
    old = registry.async_get_or_create("switch", DOMAIN, f"{DOMAIN}_{PHYSICAL}_power_control_enabled",
                                       config_entry=entry)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()

    MODE, MANUAL = _id(hass, "operating_mode"), _id(hass, "manual_power")
    assert hass.states.get(VIRTUAL).state == "heat"
    assert hass.states.get(MODE).state == "eco"
    assert hass.states.get(MANUAL).state == "low"
    assert registry.async_get(old.entity_id) is None


async def test_mode_switching_does_not_leave_manual_off(hass, eurom, controller, freezer):
    """Live 2026-12-07 (0.8.0b1): band, eco, passthrough, eco, learning in a few
    seconds. Eco made the Eurom report fan off; passthrough copied that into
    Manual power, and back in learning the heater stayed off for good."""
    MODE, MANUAL = _id(hass, "operating_mode"), _id(hass, "manual_power")
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    await _select(hass, MODE, "band")
    await _select(hass, MODE, "eco")
    # Eurom firmware on Eco: Auto, setpoint 16, fan off.
    eurom._attr_hvac_mode, eurom._attr_target_temperature, eurom._attr_fan_mode = "auto", 16, "off"
    eurom._report()
    await hass.async_block_till_done()
    await _select(hass, MODE, "passthrough")
    await _select(hass, MODE, "eco")
    await _select(hass, MODE, "learning")
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 11)
    assert hass.states.get(MANUAL).state == "auto"
    assert eurom.hvac_mode != "off" and eurom.fan_mode in ("low", "medium", "high")


async def test_manual_stage_without_expiry_gets_one_at_start(hass, eurom):
    """A manual stage saved without expiry (0.8.0b1) no longer sticks forever."""
    from homeassistant.helpers.storage import Store
    entry = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: PHYSICAL}, title="Virtual Eurom")
    entry.add_to_hass(hass)
    store = Store(hass, 1, f"{DOMAIN}_{entry.entry_id}", minor_version=2)
    await store.async_save({"target": 17, "mode": "heat", "fan": "off", "fan_expires": None})
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][entry.entry_id]
    assert ctrl.fan == "off" and ctrl.fan_expires is not None
    # The end time is stored, so a restart does not push it back again.
    saved = await Store(hass, 1, f"{DOMAIN}_{entry.entry_id}", minor_version=2).async_load()
    assert saved["fan_expires"] == ctrl.fan_expires.isoformat()


async def test_eco_firmware_setpoint_is_not_a_manual_change(hass, eurom, controller, freezer):
    """On Eco the Eurom sets its own setpoint (16) and stops the fan; that is
    not the user turning the dial, so the thermostat target must stay."""
    MODE = _id(hass, "operating_mode")
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    await _select(hass, MODE, "eco")
    eurom._attr_hvac_mode, eurom._attr_target_temperature, eurom._attr_fan_mode = "auto", 16, "off"
    eurom._report()
    await hass.async_block_till_done()
    await _advance(hass, freezer, 5)
    await _advance(hass, freezer, 5)
    assert controller.target == 17
    assert controller.fan == "auto"
    assert hass.states.get(VIRTUAL).attributes["temperature"] == 17


async def test_firmware_setpoint_after_own_fan_command_is_ignored(hass, eurom, controller, freezer):
    """Live 2026-12-07 (0.8.0b3): VCC sent fan low, the Eurom left Eco and its
    firmware restored the Comfort setpoint 21; VCC adopted 21 as the target."""
    eurom._attr_target_temperature = 16
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    assert eurom.fan_mode in ("medium", "high")
    # The cloud reports the restored setpoint a moment after the fan.
    await _advance(hass, freezer, 1)
    eurom._attr_target_temperature = 21
    eurom._report()
    await hass.async_block_till_done()
    for _ in range(3):
        await _advance(hass, freezer, 5)
    assert controller.target == 17


async def test_setpoint_dial_change_is_still_adopted(hass, eurom, controller, freezer):
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 60)  # well after VCC's last command
    eurom._attr_target_temperature = 19
    eurom._report()
    await hass.async_block_till_done()
    await _advance(hass, freezer, 5)
    await _advance(hass, freezer, 5)
    assert controller.target == 19
