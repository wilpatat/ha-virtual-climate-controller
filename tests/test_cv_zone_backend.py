"""CvZoneBackend: N radiator valves in one room, same target, no master/slave.

PR5 of the fasering (docs/design/cv-ketelsturing-opentherm.md): proves that
every valve in the zone gets the identical command independently, with no
master selection, and that a manual change on one valve is attributed to
that valve alone.
"""
from homeassistant.core import HomeAssistant

from custom_components.virtual_climate_controller.cv_zone_backend import CvZoneBackend

from .conftest import CV_ZONE_PHYSICALS, FakeSetpointThermostat


async def test_apply_sends_same_target_to_every_valve(
    hass: HomeAssistant, cv_zone_valves: list[FakeSetpointThermostat]
):
    backend = CvZoneBackend(hass, CV_ZONE_PHYSICALS)
    await backend.apply(heating_enabled=True, target=21)
    await hass.async_block_till_done()

    for valve in cv_zone_valves:
        assert valve.calls == [("hvac_mode", "heat"), ("temperature", 21)]
        assert valve._attr_hvac_mode == "heat"
        assert valve._attr_target_temperature == 21


async def test_apply_is_idempotent_across_the_zone(
    hass: HomeAssistant, cv_zone_valves: list[FakeSetpointThermostat]
):
    backend = CvZoneBackend(hass, CV_ZONE_PHYSICALS)
    await backend.apply(heating_enabled=True, target=21)
    await hass.async_block_till_done()
    for valve in cv_zone_valves:
        valve.calls.clear()

    await backend.apply(heating_enabled=True, target=21)
    await hass.async_block_till_done()
    for valve in cv_zone_valves:
        assert valve.calls == []


async def test_apply_off_turns_off_every_valve(
    hass: HomeAssistant, cv_zone_valves: list[FakeSetpointThermostat]
):
    backend = CvZoneBackend(hass, CV_ZONE_PHYSICALS)
    await backend.apply(heating_enabled=True, target=21)
    await hass.async_block_till_done()
    for valve in cv_zone_valves:
        valve.calls.clear()

    await backend.apply(heating_enabled=False, target=21)
    await hass.async_block_till_done()
    for valve in cv_zone_valves:
        assert valve.calls == [("hvac_mode", "off")]
        assert valve._attr_hvac_mode == "off"


async def test_manual_change_on_one_valve_is_attributed_to_that_valve(
    hass: HomeAssistant, cv_zone_valves: list[FakeSetpointThermostat]
):
    """No master/slave: a manual change on one valve never touches the others."""
    backend = CvZoneBackend(hass, CV_ZONE_PHYSICALS)
    await backend.apply(heating_enabled=True, target=21)
    await hass.async_block_till_done()

    old = {"hvac_mode": "heat", "temperature": 21}
    backend.on_physical_change(CV_ZONE_PHYSICALS[0], old, {"hvac_mode": "heat", "temperature": 23})

    assert backend.manual_overrides == {CV_ZONE_PHYSICALS[0]: ("temperature", 23)}
    assert backend.backends[CV_ZONE_PHYSICALS[1]].manual_override is None
