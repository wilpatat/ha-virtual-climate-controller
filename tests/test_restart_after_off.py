"""Regression: after an OFF at setpoint the controller must heat again.

Observed 2026-12-07 14:47-16:37: after OFF the Eurom also reported fan off,
the controller grouped it as a possible manual change, the grouping timer
never completed, and every evaluation stayed deferred for almost two hours.
"""
from datetime import timedelta

from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_fire_time_changed


async def _advance(hass: HomeAssistant, freezer, seconds: float) -> None:
    freezer.tick(timedelta(seconds=seconds))
    async_fire_time_changed(hass, dt_util.utcnow())
    await hass.async_block_till_done(wait_background_tasks=True)


async def test_heats_again_after_off_at_setpoint(hass, eurom, controller, freezer):
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    assert eurom.hvac_mode == "heat"
    assert eurom.fan_mode in ("high", "medium")

    # Room reaches the setpoint: controller switches the Eurom off,
    # and the Eurom also reports fan off as a side effect.
    eurom.set_room(17)
    await hass.async_block_till_done()
    await hass.async_block_till_done()
    assert eurom.hvac_mode == "off"
    assert eurom.fan_mode == "off"

    # Grouping window passes; no physical change is pending any more and the
    # virtual fan choice is unchanged (fan off was our own side effect).
    await _advance(hass, freezer, 5)
    assert not controller.feedback.external
    assert controller.fan == "auto"

    # Room cools down well below the target: heating must restart.
    eurom.set_room(14)
    await hass.async_block_till_done()
    await _advance(hass, freezer, 11)
    assert eurom.hvac_mode == "heat"
    assert eurom.fan_mode == "high"
    state = hass.states.get("climate.virtual_eurom")
    assert state.attributes["hvac_action"] == "heating"


async def test_manual_fan_change_is_still_adopted(hass, eurom, controller, freezer):
    """A real fan change on the device (no own command nearby) stays a manual override."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 10)

    await eurom.async_set_fan_mode("low")
    await hass.async_block_till_done()
    await _advance(hass, freezer, 3)
    assert controller.fan == "low"
    assert not controller.feedback.external


async def test_pending_group_never_blocks_forever(hass, eurom, controller, freezer):
    """Even if verification is lost, a pending group expires and control resumes."""
    eurom.set_room(17)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await hass.async_block_till_done()
    controller.feedback.external["fan_mode"] = "off"  # simulate a stuck group
    controller.feedback._candidate["fan_mode"] = "off"
    controller.feedback._pending_since = dt_util.utcnow()
    eurom.set_room(14)
    await hass.async_block_till_done()
    await _advance(hass, freezer, 30)
    await _advance(hass, freezer, 11)
    assert eurom.fan_mode == "high"
