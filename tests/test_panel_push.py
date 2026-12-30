"""The full-payload pushes to the panel are paced, so a large home cannot bury the browser."""
from datetime import timedelta

from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import async_fire_time_changed

from custom_components.virtual_climate_controller.panel_data import paced


async def test_many_changes_become_one_push_at_once_and_one_a_second_later(hass):
    sent = []
    push, stop = paced(hass, lambda: sent.append(1))
    for _ in range(50):
        push()
    assert len(sent) == 1, "the first change goes out at once"
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=2))
    await hass.async_block_till_done()
    assert len(sent) == 2, "the rest is one push"
    stop()


async def test_nothing_more_is_sent_after_the_panel_is_gone(hass):
    sent = []
    push, stop = paced(hass, lambda: sent.append(1))
    push()
    push()
    stop()
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=2))
    await hass.async_block_till_done()
    assert len(sent) == 1
