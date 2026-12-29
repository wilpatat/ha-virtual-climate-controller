"""One unreachable valve must not stop the zone (found by a review on 29 Dec; 0.11.0b3 had it too:
only the first valve counted, so with that one gone VCC Off left the others heating)."""
from .test_controller_cv_zone_backend import _setup_cv_zone_entry


async def _settle(hass, ctrl):
    await ctrl.evaluate()
    await hass.async_block_till_done()


async def test_the_zone_goes_on_without_its_first_valve(hass, cv_zone_valves):
    ctrl = await _setup_cv_zone_entry(hass)
    ctrl.mode = "auto"
    ctrl.target = 21
    await _settle(hass, ctrl)
    first, second = ctrl.zone_entities
    attributes = dict(hass.states.get(first).attributes)
    hass.states.async_set(first, "unavailable")
    await hass.async_block_till_done()
    assert ctrl.available
    assert ctrl.current is not None

    ctrl.target = 19.5
    await _settle(hass, ctrl)
    assert cv_zone_valves[1].target_temperature == 19.5
    ctrl.mode = "off"
    await _settle(hass, ctrl)
    assert cv_zone_valves[1].hvac_mode == "off"

    # Back with its old Heat: it gets the zone's Off too.
    cv_zone_valves[0]._attr_hvac_mode = "heat"
    hass.states.async_set(first, "heat", attributes)
    await hass.async_block_till_done()
    await _settle(hass, ctrl)
    assert cv_zone_valves[0].hvac_mode == "off"


async def test_all_valves_gone_waits_and_one_gone_still_warns(hass, cv_zone_valves):
    ctrl = await _setup_cv_zone_entry(hass)
    first, second = ctrl.zone_entities
    hass.states.async_set(first, "unavailable")
    await hass.async_block_till_done()
    assert ctrl._fault_notice
    hass.states.async_set(second, "unavailable")
    await hass.async_block_till_done()
    assert not ctrl.available
    ctrl.mode = "auto"
    await _settle(hass, ctrl)
    assert ctrl.status == "Waiting for physical heater"


async def test_a_command_to_a_valve_that_dropped_out_is_sent_again(hass, cv_zone_valves):
    ctrl = await _setup_cv_zone_entry(hass)
    backend = ctrl.cv_zone_backend.backends[ctrl.zone_entities[0]]
    from custom_components.virtual_climate_controller.setpoint_backend import _PendingCommand
    from homeassistant.util import dt as dt_util
    backend.commands["hvac_mode"] = _PendingCommand("off", dt_util.utcnow())
    hass.states.async_set(ctrl.zone_entities[0], "unavailable")
    await hass.async_block_till_done()
    await backend._verify("hvac_mode", "off")
    assert "hvac_mode" not in backend.commands
