"""The virtual and the real heater must not get mixed up (seen 29 Dec)."""
import pytest
import voluptuous as vol
from homeassistant import config_entries

from custom_components.virtual_climate_controller.const import DOMAIN
from custom_components.virtual_climate_controller.panel_shc import _mentions


def test_a_link_is_found_for_the_whole_entity_id_only():
    assert _mentions({"climate": "climate.woonkamer"}, "climate.woonkamer")
    assert not _mentions({"climate": "climate.woonkamer_2"}, "climate.woonkamer")


async def test_the_own_thermostat_cannot_be_picked_as_heater(hass, eurom, controller):
    own = next(s.entity_id for s in hass.states.async_all("climate") if s.entity_id.startswith("climate.virtual_"))
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {"backend_type": "stage"})
    with pytest.raises(vol.Invalid, match="heater_entity"):
        await hass.config_entries.flow.async_configure(result["flow_id"], {"heater_entity": own})
