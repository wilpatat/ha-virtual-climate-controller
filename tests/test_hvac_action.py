"""The thermostat says Heating while the heater runs a stage."""
from homeassistant.helpers import entity_registry as er

from custom_components.virtual_climate_controller.const import DOMAIN


def _action(hass, controller):
    entity_id = next(e.entity_id for e in er.async_entries_for_config_entry(er.async_get(hass), controller.entry.entry_id)
                     if e.domain == "climate" and e.platform == DOMAIN)
    return hass.states.get(entity_id).attributes.get("hvac_action")


async def test_a_running_fan_stage_is_heating_whatever_the_heater_own_setpoint_says(hass, eurom, controller):
    await controller.set_climate_request(hvac_mode="heat", temperature=22)
    # In a fixed stage the tested Eurom ignores its own setpoint and keeps heating.
    for setpoint in (21, 7):
        eurom._attr_hvac_mode = "auto"
        eurom._attr_fan_mode = "medium"
        eurom._attr_target_temperature = setpoint
        eurom.async_write_ha_state()
        await hass.async_block_till_done()
        assert _action(hass, controller) == "heating", setpoint
