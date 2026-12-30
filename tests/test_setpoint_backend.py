"""SetpointBackend: Heat/Off + setpoint, 1:1 passthrough, no hardware needed.

First real test of the new backend (see
docs/design/cv-ketelsturing-opentherm.md, PR2 of the fasering): proves the
command lifecycle and manual-change detection work against a fake CV
thermostat, before any config-flow wiring exists.
"""
from homeassistant.core import HomeAssistant

from custom_components.virtual_climate_controller.setpoint_backend import SetpointBackend

from .conftest import SETPOINT_PHYSICAL, FakeSetpointThermostat


async def test_apply_turns_on_and_sets_target(hass: HomeAssistant, setpoint_thermostat: FakeSetpointThermostat):
    backend = SetpointBackend(hass, SETPOINT_PHYSICAL)
    await backend.apply(heating_enabled=True, target=21)
    await hass.async_block_till_done()
    assert setpoint_thermostat.calls == [("hvac_mode", "heat"), ("temperature", 21)]
    assert setpoint_thermostat._attr_hvac_mode == "heat"
    assert setpoint_thermostat._attr_target_temperature == 21


async def test_apply_is_idempotent(hass: HomeAssistant, setpoint_thermostat: FakeSetpointThermostat):
    backend = SetpointBackend(hass, SETPOINT_PHYSICAL)
    await backend.apply(heating_enabled=True, target=21)
    await hass.async_block_till_done()
    setpoint_thermostat.calls.clear()

    # Same target again: no repeat commands, exactly the 1:1 passthrough intent.
    await backend.apply(heating_enabled=True, target=21)
    await hass.async_block_till_done()
    assert setpoint_thermostat.calls == []


async def test_apply_off(hass: HomeAssistant, setpoint_thermostat: FakeSetpointThermostat):
    backend = SetpointBackend(hass, SETPOINT_PHYSICAL)
    await backend.apply(heating_enabled=True, target=21)
    await hass.async_block_till_done()
    setpoint_thermostat.calls.clear()

    await backend.apply(heating_enabled=False, target=21)
    await hass.async_block_till_done()
    assert setpoint_thermostat.calls == [("hvac_mode", "off")]
    assert setpoint_thermostat._attr_hvac_mode == "off"


async def test_manual_setpoint_change_is_flagged_not_fought(
    hass: HomeAssistant, setpoint_thermostat: FakeSetpointThermostat
):
    """A setpoint change VCC did not request is a manual override, not an echo."""
    backend = SetpointBackend(hass, SETPOINT_PHYSICAL)
    await backend.apply(heating_enabled=True, target=21)
    await hass.async_block_till_done()

    old = {"hvac_mode": "heat", "temperature": 21}
    # Someone turns the physical dial to 23 directly, outside VCC.
    backend.on_physical_change(old, {"hvac_mode": "heat", "temperature": 23})

    assert backend.manual_override == ("temperature", 23)


async def test_own_command_confirms_without_flagging_manual(
    hass: HomeAssistant, setpoint_thermostat: FakeSetpointThermostat
):
    """VCC's own command, reported back while still pending, is a confirm, not a manual override."""
    backend = SetpointBackend(hass, SETPOINT_PHYSICAL)
    # Simulate the command still being pending when the state_changed event
    # for it arrives (the usual case for an integration with a reporting
    # delay, unlike the synchronous fake used elsewhere in this file).
    from custom_components.virtual_climate_controller.setpoint_backend import _PendingCommand
    from homeassistant.util import dt as dt_util

    backend.commands["temperature"] = _PendingCommand(21, dt_util.utcnow())
    backend.on_physical_change({"hvac_mode": "heat", "temperature": 18}, {"hvac_mode": "heat", "temperature": 21})

    assert backend.manual_override is None
    assert "temperature" not in backend.commands


async def test_a_finer_target_is_sent_in_the_step_of_the_device(hass: HomeAssistant):
    calls = []

    async def set_temperature(call):
        calls.append(call.data["temperature"])
        hass.states.async_set("climate.kraan_stap", "heat", {"temperature": call.data["temperature"], "target_temp_step": 0.5})

    hass.services.async_register("climate", "set_temperature", set_temperature)
    hass.states.async_set("climate.kraan_stap", "heat", {"temperature": 20.0, "target_temp_step": 0.5})
    backend = SetpointBackend(hass, "climate.kraan_stap")
    for _ in range(3):
        await backend.apply(True, 22.486)
    assert calls == [22.5]
    assert backend.status == "Confirmed temperature=22.5"
    assert backend.device_setpoint(22.25) == 22.5
    hass.states.async_set("climate.kraan_stap", "heat", {"temperature": 22.5})
    assert backend.device_setpoint(22.486) == 22.5
    assert backend.device_setpoint(18.33) == 18.3
