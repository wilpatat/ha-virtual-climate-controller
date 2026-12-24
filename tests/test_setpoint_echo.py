"""A late echo of VCC's own setpoint on a valve or CV thermostat is not a hand change.

Same rule as feedback.py for the Eurom: after its command was confirmed, a late report of
the value VCC itself sent is ignored, but a real change to another value is still taken over.

The commands go through SetpointBackend._call, so the value VCC sent is recorded the same
way as in production; only the climate service itself is a stub.
"""
from datetime import timedelta

from homeassistant.util import dt as dt_util

from custom_components.virtual_climate_controller.setpoint_backend import ECHO_SECONDS, SetpointBackend

SOURCE = "climate.test_kraan"


async def _noop(call):
    return None


async def _backend_after_sending(hass, value):
    """A backend that has just sent temperature=value and had it confirmed."""
    hass.services.async_register("climate", "set_temperature", _noop)
    backend = SetpointBackend(hass, SOURCE)
    await backend._call("set_temperature", "temperature", value, temperature=value)
    backend.commands.pop("temperature", None)  # confirmed, as on_physical_change does
    return backend


async def test_a_late_echo_of_own_setpoint_is_not_a_hand_change(hass):
    backend = await _backend_after_sending(hass, 17)
    backend.on_physical_change({"temperature": 16}, {"temperature": 17})  # late echo of 17
    assert backend.manual_override is None
    backend.stop()


async def test_a_real_change_to_another_value_is_still_a_hand_change(hass):
    backend = await _backend_after_sending(hass, 17)
    backend.on_physical_change({"temperature": 17}, {"temperature": 19})  # dial, not an echo
    assert backend.manual_override == ("temperature", 19)
    backend.stop()


async def test_an_old_setpoint_outside_the_window_counts_again(hass):
    backend = await _backend_after_sending(hass, 17)
    backend._last_sent["temperature"] = (17, dt_util.utcnow() - timedelta(seconds=ECHO_SECONDS + 60))
    backend.on_physical_change({"temperature": 16}, {"temperature": 17})
    assert backend.manual_override == ("temperature", 17)
    backend.stop()
