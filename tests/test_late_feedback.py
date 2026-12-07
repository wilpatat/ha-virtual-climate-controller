"""The Eurom reports state through the cloud, sometimes seconds late.

Its own OFF, reported late together with the fan-off side effect, must never be
taken as a manual change: VCC would otherwise switch the thermostat off or hold
a manual Off stage by itself.
"""
from datetime import timedelta

from homeassistant.core import callback
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from .conftest import VIRTUAL


async def _advance(hass, freezer, seconds):
    for _ in range(int(seconds)):
        freezer.tick(timedelta(seconds=1))
        async_fire_time_changed(hass, dt_util.utcnow())
        await hass.async_block_till_done(wait_background_tasks=True)
        await hass.async_block_till_done(wait_background_tasks=True)


async def test_late_reported_own_off_is_not_manual(hass, eurom, controller, freezer):
    eurom.report_delay = 4
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 20)
    assert eurom.hvac_mode == "heat"

    eurom.set_room(17)
    await _advance(hass, freezer, 30)
    assert eurom.hvac_mode == "off"
    assert controller.mode == "heat"
    assert controller.fan == "auto"
    assert hass.states.get(VIRTUAL).state == "heat"

    eurom.set_room(14)
    await _advance(hass, freezer, 30)
    assert eurom.hvac_mode == "heat"
