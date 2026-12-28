"""Operating mode and manual power moved off the thermostat (0.7.0)."""
from datetime import timedelta

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed

from custom_components.virtual_climate_controller.const import CONF_HEATER_ENTITY, DOMAIN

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
    hass_storage[f"virtual_climate_controller_{entry.entry_id}"] = {
        "version": 1, "key": f"virtual_climate_controller_{entry.entry_id}",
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
    assert hass.states.get(VIRTUAL).state == "auto"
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
    eurom._attr_target_temperature, eurom._attr_preset_mode = 16, "eco"
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    assert eurom.fan_mode in ("medium", "high")
    # The cloud reports the firmware leaving Eco, with its Comfort setpoint.
    await _advance(hass, freezer, 1)
    eurom._attr_target_temperature, eurom._attr_preset_mode = 21, "comfort"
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



async def test_dial_right_after_a_vcc_command_is_adopted(hass, eurom, controller, freezer):
    """Live 2026-12-07 (0.8.0b4): the dial was turned to 17 seconds after VCC
    sent Off; b4 ignored it as a firmware side effect."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=18)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 1)
    eurom._attr_target_temperature = 19
    eurom._report()
    await hass.async_block_till_done()
    for _ in range(3):
        await _advance(hass, freezer, 5)
    assert controller.target == 19


async def test_same_stage_on_the_device_later_is_not_an_echo(hass, eurom, controller, freezer):
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 11)
    assert eurom.fan_mode == "high"
    await _advance(hass, freezer, 60)
    for stage in ("medium", "high"):  # down and up again on the device
        eurom._attr_fan_mode = stage
        eurom._report()
        await hass.async_block_till_done()
        await _advance(hass, freezer, 3)
    assert controller.fan == "high"


async def test_switching_on_at_the_device_ends_manual_off(hass, eurom, controller, freezer):
    """Live 2026-12-07 (0.8.0b4): with Manual power Off, switching the Eurom
    on again at the device was answered by VCC sending Off, again and again."""
    MANUAL = _id(hass, "manual_power")
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _select(hass, MANUAL, "off")
    await _advance(hass, freezer, 11)
    assert eurom.hvac_mode == "off"
    await _advance(hass, freezer, 30)
    # Power button: the cloud reports Heat first, the fan stage a moment later.
    off_calls = sum(1 for c in eurom.calls if c == ("hvac_mode", "off"))
    eurom._attr_hvac_mode = "heat"
    eurom._report()
    await hass.async_block_till_done()
    await _advance(hass, freezer, 1)
    assert sum(1 for c in eurom.calls if c == ("hvac_mode", "off")) == off_calls  # no fight
    eurom._attr_fan_mode = "low"
    eurom._report()
    await hass.async_block_till_done()
    for _ in range(4):
        await _advance(hass, freezer, 3)
    assert controller.fan == "low"
    assert eurom.hvac_mode != "off"


async def test_setpoint_on_the_device_only_moves_the_target(hass, eurom, controller, freezer):
    """The owner's rule: a setpoint on the Eurom moves only the virtual target;
    the firmware Auto that comes with it is overridden by VCC's own stage."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 60)
    fan_calls = sum(1 for c in eurom.calls if c[0] == "fan_mode")
    eurom._attr_target_temperature, eurom._attr_hvac_mode = 19, "auto"
    eurom._report()
    await hass.async_block_till_done()
    for _ in range(4):
        await _advance(hass, freezer, 5)
    assert controller.target == 19
    assert controller.fan == "auto"
    assert sum(1 for c in eurom.calls if c[0] == "fan_mode") > fan_calls  # VCC took over again
    assert not [c for c in eurom.calls if c[0] == "temperature"]  # never writes the setpoint


async def test_hand_control_on_the_eurom_is_followed_not_fought(hass, eurom, controller, freezer):
    """Live 2026-12-07 (0.8.0b5): stage and power buttons on the Eurom were
    answered by VCC switching it off again and again. Now a stage or power
    change on the device starts hand control: VCC follows the device for the
    manual expiry time, then regulates again."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 60)
    commands = len(eurom.calls)
    # Stage down to off on the device, then power off, then on again on Low.
    for change in ({"_attr_fan_mode": "low"}, {"_attr_fan_mode": "off"},
                   {"_attr_hvac_mode": "off"}, {"_attr_hvac_mode": "heat", "_attr_fan_mode": "low"}):
        for attr, value in change.items():
            setattr(eurom, attr, value)
        eurom._report()
        await hass.async_block_till_done()
        await _advance(hass, freezer, 4)
    assert controller.hold_active
    assert eurom.hvac_mode == "heat" and eurom.fan_mode == "low"
    assert len(eurom.calls) == commands  # VCC sent nothing while the user operated the Eurom
    assert hass.states.get(VIRTUAL).state == "auto"
    assert hass.states.get(VIRTUAL).attributes["hand_control_until"] is not None
    # After the hold VCC regulates again (manual stage expired at the same time).
    await _advance(hass, freezer, 121 * 60)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 11)
    assert not controller.hold_active
    assert controller.fan == "auto"
    assert eurom.fan_mode in ("medium", "high")


async def test_thermostat_request_ends_hand_control(hass, eurom, controller, freezer):
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 60)
    eurom._attr_fan_mode = "low"
    eurom._report()
    await hass.async_block_till_done()
    await _advance(hass, freezer, 4)
    assert controller.hold_active
    await hass.services.async_call("climate", "set_hvac_mode",
                                   {"entity_id": VIRTUAL, "hvac_mode": "auto"}, blocking=True)
    await _advance(hass, freezer, 11)
    assert not controller.hold_active and controller.fan == "auto"
    assert eurom.fan_mode in ("medium", "high")


async def _device(hass, eurom, freezer, **attrs):
    for attr, value in attrs.items():
        setattr(eurom, f"_attr_{attr}", value)
    eurom._report()
    await hass.async_block_till_done()
    await _advance(hass, freezer, 4)


async def test_hand_control_keeps_auto(hass, eurom, controller, freezer):
    """0.8.0b7: a stage on the Eurom starts hand control but leaves Auto as Auto."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="auto", temperature=17)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 60)
    await _device(hass, eurom, freezer, fan_mode="low")
    assert controller.hold_active
    assert hass.states.get(VIRTUAL).state == "auto"


async def test_setpoint_on_the_device_ends_hand_control(hass, eurom, controller, freezer):
    """Live 2026-12-07 (0.8.0b6): after stage buttons, setpoint changes on the
    Eurom were not regulated because hand control kept running for two hours.
    The owner: a setpoint on the Eurom hands control back within about 10 s."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 60)
    await _device(hass, eurom, freezer, fan_mode="low")
    assert controller.hold_active and controller.fan == "low"
    await _device(hass, eurom, freezer, target_temperature=20, hvac_mode="auto")
    assert controller.target == 20
    assert controller.hold_active  # short settle pause, not two hours
    await _advance(hass, freezer, 10)
    assert not controller.hold_active
    assert controller.fan == "auto"  # the hand stage belonged to hand control
    await _advance(hass, freezer, 11)
    assert eurom.fan_mode in ("medium", "high")
    assert hass.states.get(VIRTUAL).state == "auto"


async def test_hand_off_stage_does_not_outlive_hand_control(hass, eurom, controller, freezer):
    """Live 2026-12-07 (0.8.0b6): stage Off on the Eurom, then SHC moved the
    target. That ended hand control, but the adopted Off stage stayed and VCC
    switched the heater off below target."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 60)
    await _device(hass, eurom, freezer, fan_mode="off")
    assert controller.hold_active and controller.fan == "off"
    await controller.set_climate_request(hvac_mode="heat", temperature=21)
    await _advance(hass, freezer, 11)
    assert controller.fan == "auto"
    assert eurom.hvac_mode != "off" and eurom.fan_mode in ("medium", "high")


async def test_card_stage_survives_a_setpoint_on_the_device(hass, eurom, controller, freezer):
    """A stage chosen on the card is the user's virtual choice, not hand control."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 60)
    await hass.services.async_call("climate", "set_fan_mode",
                                   {"entity_id": VIRTUAL, "fan_mode": "low"}, blocking=True)
    await _advance(hass, freezer, 30)
    await _device(hass, eurom, freezer, target_temperature=19, hvac_mode="auto")
    await _advance(hass, freezer, 11)
    assert controller.target == 19 and controller.fan == "low"


async def test_power_off_and_on_at_the_device_returns_to_auto(hass, eurom, controller, freezer):
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="auto", temperature=17)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 60)
    await _device(hass, eurom, freezer, hvac_mode="off")
    assert hass.states.get(VIRTUAL).state == "off"
    await _device(hass, eurom, freezer, hvac_mode="heat", fan_mode="low")
    await _advance(hass, freezer, 4)
    assert hass.states.get(VIRTUAL).state == "auto"


async def test_dial_on_the_eurom_is_not_fought(hass, eurom, controller, freezer):
    """Live 2026-12-07 (0.8.0b8): the setpoint was turned to the room
    temperature on the Eurom. While the dial was turned, the firmware switched
    to its own Auto every few seconds and VCC answered each time with Off
    (five Offs in 15 s). VCC now waits 10 s after a setpoint on the Eurom."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="auto", temperature=17)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 60)
    def offs():
        return sum(1 for c in eurom.calls if c == ("hvac_mode", "off"))
    before = offs()
    await _device(hass, eurom, freezer, target_temperature=15, hvac_mode="auto", fan_mode="off")
    await _device(hass, eurom, freezer, target_temperature=14.5)
    await _device(hass, eurom, freezer, target_temperature=15)
    assert controller.target == 15
    assert offs() == before  # nothing sent while the user turned the dial
    await _advance(hass, freezer, 12)
    await _advance(hass, freezer, 12)
    assert not controller.hold_active
    assert offs() == before + 1  # then VCC regulates: room at target, one Off


async def test_migrates_old_lead_defaults_to_zero(hass, eurom, hass_storage):
    """0.8.1b4: untouched factory lead values (2.3/3.5/5.9) are reset to 0 once."""
    entry = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: PHYSICAL},
                            title="Virtual Eurom", entry_id="oldleads")
    entry.add_to_hass(hass)
    hass_storage[f"virtual_climate_controller_{entry.entry_id}"] = {
        "version": 1, "key": f"virtual_climate_controller_{entry.entry_id}",
        "data": {"target": 18, "mode": "off", "lead_low": 2.3, "lead_medium": 3.5, "lead_high": 5.9},
    }
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][entry.entry_id]
    assert ctrl.values["lead_low"] == 0.0
    assert ctrl.values["lead_medium"] == 0.0
    assert ctrl.values["lead_high"] == 0.0


async def test_keeps_a_deliberately_set_lead_value(hass, eurom, hass_storage):
    """A value someone actually set (not all three at the old factory defaults) survives migration."""
    entry = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: PHYSICAL},
                            title="Virtual Eurom", entry_id="customleads")
    entry.add_to_hass(hass)
    hass_storage[f"virtual_climate_controller_{entry.entry_id}"] = {
        "version": 1, "key": f"virtual_climate_controller_{entry.entry_id}",
        "data": {"target": 18, "mode": "off", "lead_low": 2.3, "lead_medium": 4.1, "lead_high": 5.9},
    }
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][entry.entry_id]
    assert ctrl.values["lead_medium"] == 4.1  # not reset: not all three matched the old factory values
    assert ctrl.values["lead_low"] == 2.3 and ctrl.values["lead_high"] == 5.9


async def test_lead_migration_runs_only_once(hass, eurom, hass_storage):
    """A user who deliberately resets Low/Medium/High back to 2.3/3.5/5.9 after the migration keeps them."""
    entry = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: PHYSICAL},
                            title="Virtual Eurom", entry_id="remigrated")
    entry.add_to_hass(hass)
    hass_storage[f"virtual_climate_controller_{entry.entry_id}"] = {
        "version": 1, "key": f"virtual_climate_controller_{entry.entry_id}",
        "data": {"target": 18, "mode": "off", "lead_low": 2.3, "lead_medium": 3.5, "lead_high": 5.9,
                 "lead_defaults_migrated": 1.0},
    }
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][entry.entry_id]
    assert ctrl.values["lead_low"] == 2.3 and ctrl.values["lead_medium"] == 3.5 and ctrl.values["lead_high"] == 5.9


async def test_hand_control_overrides_room_overshoot(hass, eurom, controller, freezer):
    """A low target left over from a setback (e.g. night mode) must not stop
    the user from turning the Eurom on by hand: room-overshoot safety is for
    VCC's own automatic control, not for someone operating the device
    themselves. The heater's own overheat limit (heater_limit) still applies;
    see test_heater_limit_still_applies_during_hand_control."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="auto", temperature=10)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 60)
    assert eurom.hvac_mode == "off"  # room already well above the low target
    await _device(hass, eurom, freezer, hvac_mode="heat", fan_mode="low")
    assert controller.hold_active
    assert eurom.hvac_mode == "heat" and eurom.fan_mode == "low"
    # VCC must not immediately answer the manual on with an Off.
    await _advance(hass, freezer, 5)
    assert controller.hold_active
    assert eurom.hvac_mode == "heat" and eurom.fan_mode == "low"


async def test_heater_limit_still_applies_during_hand_control(hass, eurom, controller, freezer):
    """The device's own overheat limit protects the heater itself and must
    keep working even while the user operates the Eurom by hand."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 60)
    await _device(hass, eurom, freezer, fan_mode="low")
    assert controller.hold_active and controller.fan == "low"
    commands = len(eurom.calls)
    eurom.set_room(31, sensor=False)  # the heater's own reading, not the room
    await _advance(hass, freezer, 11)
    assert len(eurom.calls) > commands
    assert eurom.hvac_mode == "off"


async def test_shc_resending_the_same_schedule_does_not_end_hand_control(hass, eurom, controller, freezer):
    """Live 2026-12-12 (0.9.0b2): with Smart Heating Control in Auto, a stage
    set by hand on the Eurom never held: SHC resends its schedule (the same
    mode and target) every so often, and VCC was ending hand control on every
    such repeat, not only on a real change."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="auto", temperature=17)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 60)
    await _device(hass, eurom, freezer, fan_mode="low")
    assert controller.hold_active and controller.fan == "low"
    # SHC resends the identical schedule it already sent (no real change).
    await controller.set_climate_request(hvac_mode="auto", temperature=17)
    assert controller.hold_active
    assert eurom.fan_mode == "low"
    # A genuine new target from SHC still ends hand control as before.
    await controller.set_climate_request(hvac_mode="auto", temperature=19)
    assert not controller.hold_active
