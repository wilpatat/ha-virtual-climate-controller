"""A late echo of VCC's own setpoint on a valve or CV thermostat is not a hand change.

Same rule as feedback.py for the Eurom: after its command was confirmed, a late report of
the value VCC itself sent is ignored, but a real change to another value is still taken over.
"""
from datetime import timedelta

from homeassistant.util import dt as dt_util

from custom_components.virtual_climate_controller.setpoint_backend import ECHO_SECONDS, SetpointBackend


def _backend(hass):
    return SetpointBackend(hass, "climate.test_kraan")


async def test_a_late_echo_of_own_setpoint_is_not_a_hand_change(hass):
    backend = _backend(hass)
    backend._last_sent["temperature"] = (17, dt_util.utcnow())
    backend.on_physical_change({"temperature": 16}, {"temperature": 17})
    assert backend.manual_override is None


async def test_a_real_change_to_another_value_is_still_a_hand_change(hass):
    backend = _backend(hass)
    backend._last_sent["temperature"] = (17, dt_util.utcnow())
    backend.on_physical_change({"temperature": 17}, {"temperature": 19})
    assert backend.manual_override == ("temperature", 19)


async def test_an_old_setpoint_outside_the_window_counts_again(hass):
    backend = _backend(hass)
    backend._last_sent["temperature"] = (17, dt_util.utcnow() - timedelta(seconds=ECHO_SECONDS + 60))
    backend.on_physical_change({"temperature": 16}, {"temperature": 17})
    assert backend.manual_override == ("temperature", 17)
