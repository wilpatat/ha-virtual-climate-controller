"""The thermostat says Heating only when the heater can actually be warming."""
from homeassistant.helpers import entity_registry as er

from custom_components.virtual_climate_controller.const import DOMAIN


def _action(hass, controller):
    entity_id = next(e.entity_id for e in er.async_entries_for_config_entry(er.async_get(hass), controller.entry.entry_id)
                     if e.domain == "climate" and e.platform == DOMAIN)
    return hass.states.get(entity_id).attributes.get("hvac_action")


async def test_a_fan_stage_with_a_setpoint_far_below_the_reading_is_idle(hass, eurom, controller):
    await controller.set_climate_request(hvac_mode="heat", temperature=22)
    # The device runs its fan on Medium with a setpoint above its reading, then something
    # else sets it to 7 while the fan stays on.
    for setpoint, expected in ((21, "heating"), (7, "idle")):
        eurom._attr_hvac_mode = "auto"
        eurom._attr_fan_mode = "medium"
        eurom._attr_target_temperature = setpoint
        eurom.async_write_ha_state()
        await hass.async_block_till_done()
        assert _action(hass, controller) == expected, setpoint
