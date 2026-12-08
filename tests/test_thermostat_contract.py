"""Smart Heating Control must see a plain heating thermostat.

These tests pin the public contract of the virtual climate entity (0.7.0):
only Off and Heat, a target temperature, the current temperature and an
honest hvac_action. Everything Eurom-specific stays in separate entities.
"""
from datetime import timedelta

import pytest
from homeassistant.components.climate import ClimateEntityFeature
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import async_fire_time_changed

from .conftest import VIRTUAL

STANDARD_ATTRIBUTES = {
    "hvac_modes", "min_temp", "max_temp", "target_temp_step", "current_temperature",
    "temperature", "hvac_action", "friendly_name", "supported_features", "temperature_unit",
}
VCC_ATTRIBUTES = {
    "operating_mode", "manual_power", "physical_hvac_mode", "heating_feedback_source",
    "room_temperature_source", "heater_reading", "hand_control_until",
}


async def _advance(hass: HomeAssistant, freezer, seconds: float) -> None:
    freezer.tick(timedelta(seconds=seconds))
    async_fire_time_changed(hass, dt_util.utcnow())
    await hass.async_block_till_done(wait_background_tasks=True)


async def test_only_plain_thermostat_attributes(hass, eurom, controller):
    state = hass.states.get(VIRTUAL)
    assert state.attributes["hvac_modes"] == ["off", "auto"]
    assert state.attributes["supported_features"] == (
        ClimateEntityFeature.TARGET_TEMPERATURE
        | ClimateEntityFeature.TURN_ON
        | ClimateEntityFeature.TURN_OFF
        | ClimateEntityFeature.FAN_MODE
    )
    assert set(state.attributes) <= STANDARD_ATTRIBUTES | VCC_ATTRIBUTES | {"fan_mode", "fan_modes"}
    # Fan mode is Manual power, the way a normal thermostat shows its fan
    # buttons. SHC does not use fan modes. Presets stay off the thermostat:
    # SHC reads and sets presets itself.
    assert state.attributes["fan_modes"] == ["auto", "off", "low", "medium", "high"]
    assert state.attributes["fan_mode"] == "auto"
    for shc_relevant in ("preset_mode", "preset_modes"):
        assert shc_relevant not in state.attributes


async def test_fan_mode_is_manual_power(hass, eurom, controller, freezer):
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await hass.services.async_call("climate", "set_fan_mode",
                                   {"entity_id": VIRTUAL, "fan_mode": "low"}, blocking=True)
    await _advance(hass, freezer, 11)
    assert controller.fan == "low" and controller.fan_expires is not None
    assert eurom.fan_mode == "low"
    assert hass.states.get(VIRTUAL).attributes["fan_mode"] == "low"
    await hass.services.async_call("climate", "set_fan_mode",
                                   {"entity_id": VIRTUAL, "fan_mode": "auto"}, blocking=True)
    assert controller.fan == "auto" and controller.fan_expires is None


async def test_shc_schedule_drives_the_heater(hass, eurom, controller, shc, freezer):
    eurom.set_room(15)
    await shc.heat()
    await shc.level(17)
    await _advance(hass, freezer, 11)
    state = hass.states.get(VIRTUAL)
    assert state.state == "auto"
    assert state.attributes["temperature"] == 17
    assert state.attributes["hvac_action"] == "heating"
    assert eurom.fan_mode in ("medium", "high")
    # The target is internal: it is never written to the Eurom.
    assert not [c for c in eurom.calls if c[0] == "temperature"]

    # Away level: the room is far above it, so the Eurom goes off.
    await shc.level(7)
    await hass.async_block_till_done()
    assert eurom.hvac_mode == "off"
    assert hass.states.get(VIRTUAL).attributes["hvac_action"] == "idle"


async def test_combined_request_is_one_change(hass, eurom, controller, shc, freezer):
    eurom.set_room(15)
    await shc.heat_to(19)
    await _advance(hass, freezer, 11)
    state = hass.states.get(VIRTUAL)
    assert (state.state, state.attributes["temperature"]) == ("auto", 19)
    assert eurom.hvac_mode == "heat"


async def test_turn_on_and_off(hass, eurom, controller, freezer):
    eurom.set_room(15)
    await hass.services.async_call("climate", "turn_on", {"entity_id": VIRTUAL}, blocking=True)
    assert hass.states.get(VIRTUAL).state == "auto"
    await hass.services.async_call("climate", "turn_off", {"entity_id": VIRTUAL}, blocking=True)
    await hass.async_block_till_done()
    state = hass.states.get(VIRTUAL)
    assert state.state == "off"
    assert state.attributes["hvac_action"] == "off"
    assert eurom.hvac_mode == "off"


async def test_auto_hands_control_back_to_vcc(hass, eurom, controller, freezer):
    """Auto is VCC's own regulation; Auto clears a manual stage. Live 2026-12-07
    (0.8.0b6): a fan button switched Auto to Heat. The owner wants the mode to
    stay Auto: only the user or SHC changes the mode (0.8.0b7)."""
    eurom.set_room(15)
    await hass.services.async_call("climate", "set_hvac_mode",
                                   {"entity_id": VIRTUAL, "hvac_mode": "auto"}, blocking=True)
    await controller.set_climate_request(temperature=17)
    await _advance(hass, freezer, 11)
    assert hass.states.get(VIRTUAL).state == "auto"
    assert eurom.fan_mode in ("medium", "high")
    await hass.services.async_call("climate", "set_fan_mode",
                                   {"entity_id": VIRTUAL, "fan_mode": "low"}, blocking=True)
    await _advance(hass, freezer, 11)
    assert hass.states.get(VIRTUAL).state == "auto"
    assert hass.states.get(VIRTUAL).attributes["fan_mode"] == "low"
    assert eurom.fan_mode == "low"
    await hass.services.async_call("climate", "set_hvac_mode",
                                   {"entity_id": VIRTUAL, "hvac_mode": "auto"}, blocking=True)
    await _advance(hass, freezer, 11)
    assert hass.states.get(VIRTUAL).state == "auto"
    assert controller.fan == "auto"


async def test_vcc_never_changes_target_or_mode_itself(hass, eurom, controller, shc, freezer):
    """Only service calls change mode and target; the Eurom's side effects never do."""
    changes = []

    def _record(event):
        if event.data["entity_id"] != VIRTUAL or not event.data["old_state"]:
            return
        old, new = event.data["old_state"], event.data["new_state"]
        if old.state != new.state or old.attributes.get("temperature") != new.attributes.get("temperature"):
            changes.append((new.state, new.attributes.get("temperature")))

    eurom.set_room(15)
    await shc.heat_to(17)
    await hass.async_block_till_done()
    unsub = hass.bus.async_listen("state_changed", _record)
    # Heat, reach the target (own OFF with fan off side effect), cool, heat again.
    await _advance(hass, freezer, 11)
    eurom.set_room(17)
    await hass.async_block_till_done()
    await _advance(hass, freezer, 5)
    eurom.set_room(14)
    await hass.async_block_till_done()
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 60)
    unsub()
    assert eurom.fan_mode == "high"
    assert changes == []


async def test_shc_sends_auto_and_keeps_a_card_stage(hass, eurom, controller, shc, freezer):
    """0.8.0b8: SHC picks Heat when offered (util.heat_mode), so VCC offers
    only Off and Auto. A scheduler target with the same mode keeps a card stage."""
    assert "heat" not in hass.states.get(VIRTUAL).attributes["hvac_modes"]
    eurom.set_room(15)
    await shc.heat_to(17)
    await _advance(hass, freezer, 11)
    assert hass.states.get(VIRTUAL).state == "auto"
    await hass.services.async_call("climate", "set_fan_mode",
                                   {"entity_id": VIRTUAL, "fan_mode": "low"}, blocking=True)
    await shc.heat_to(18)
    await _advance(hass, freezer, 11)
    assert controller.fan == "low" and eurom.fan_mode == "low"
