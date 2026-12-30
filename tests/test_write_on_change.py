"""A notify without a change does not rewrite the config entities (on_change.py)."""
from datetime import timedelta

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant.common import MockConfigEntry

from custom_components.virtual_climate_controller.const import CONF_HEATER_ENTITY, DOMAIN

from .conftest import PHYSICAL, FakeEurom


async def test_unchanged_settings_are_not_written_again(hass: HomeAssistant, eurom: FakeEurom, freezer):
    entry = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: PHYSICAL}, title="Virtual Eurom")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][entry.entry_id]
    registry = er.async_get(hass)
    ids = [r.entity_id for r in registry.entities.values()
           if r.config_entry_id == entry.entry_id and r.domain in ("number", "select", "switch") and not r.disabled]
    assert ids
    ctrl.notify()
    before = {i: hass.states.get(i).last_reported for i in ids}

    freezer.tick(timedelta(seconds=5))
    ctrl.notify()
    assert {i: hass.states.get(i).last_reported for i in ids} == before

    await ctrl.set_log_level("debug")
    log_level = next(i for i in ids if i.endswith("logging_level"))
    assert hass.states.get(log_level).state == "debug"
