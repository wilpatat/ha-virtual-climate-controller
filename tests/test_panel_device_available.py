"""A device card knows whether its device can be reached."""
from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

from custom_components.virtual_climate_controller.const import CONF_HEATER_ENTITY, DOMAIN
from custom_components.virtual_climate_controller.panel_data import _device_rows

from .conftest import PHYSICAL, FakeEurom


async def test_unreachable_heater_is_marked(hass: HomeAssistant, eurom: FakeEurom):
    entry = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: PHYSICAL}, title="Virtual Eurom")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][entry.entry_id]
    assert [d["available"] for d in _device_rows(hass, ctrl)] == [True]
    hass.states.async_set(PHYSICAL, "unavailable")
    await hass.async_block_till_done()
    assert [d["available"] for d in _device_rows(hass, ctrl)] == [False]
