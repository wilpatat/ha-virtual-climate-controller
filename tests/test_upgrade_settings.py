"""Upgrading an existing installation's settings store.

Two one-time migrations in the settings store, both reached by a HACS update
from an older release:

* storage.py, minor version 1 -> 2 (0.6.x): the old "auto" mode became "heat",
  and an entry without fan_expires gets the key.
* controller.py, _migrate_lead_defaults (0.8.1): the untouched factory lead
  values (2.3/3.5/5.9) are reset once to 0.0; a changed value is kept.

test_operating_mode.py already covers the marker that stops the lead reset
from running a second time; these tests cover the first run.
"""
from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

from custom_components.virtual_climate_controller.const import CONF_HEATER_ENTITY, DOMAIN
from custom_components.virtual_climate_controller.storage import SettingsStore

from .conftest import PHYSICAL


def _settings_entry(hass: HomeAssistant, hass_storage, entry_id: str, data: dict, minor: int):
    entry = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: PHYSICAL},
                            title="Virtual Eurom", entry_id=entry_id)
    entry.add_to_hass(hass)
    key = f"{DOMAIN}_{entry_id}"
    hass_storage[key] = {"version": 1, "minor_version": minor, "key": key, "data": data}
    return entry


async def test_0_6_auto_mode_becomes_heat_on_upgrade(hass: HomeAssistant, eurom, hass_storage):
    """The stored 0.6 "auto" becomes "heat" in the store; the thermostat has no Heat (public_mode), so
    VCC runs it as Auto again. The owner sees Auto, as before the update."""
    entry = _settings_entry(hass, hass_storage, "from06", {"target": 18, "mode": "auto", "fan": "off"}, minor=1)
    migrated = await SettingsStore(hass, "from06").async_load()
    assert migrated["mode"] == "heat"
    assert "fan_expires" in migrated
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][entry.entry_id]
    assert ctrl.mode == "auto"


async def test_factory_lead_values_are_reset_to_zero_once(hass: HomeAssistant, eurom, hass_storage):
    entry = _settings_entry(hass, hass_storage, "factory_lead",
                            {"target": 18, "mode": "off", "lead_low": 2.3, "lead_medium": 3.5, "lead_high": 5.9},
                            minor=2)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][entry.entry_id]
    assert ctrl.values["lead_low"] == 0.0
    assert ctrl.values["lead_medium"] == 0.0
    assert ctrl.values["lead_high"] == 0.0
    assert ctrl.values["lead_defaults_migrated"] == 1.0


async def test_a_changed_lead_value_is_kept_on_upgrade(hass: HomeAssistant, eurom, hass_storage):
    """Only the exact factory set is reset; one value the owner changed means the set was tuned, so keep it."""
    entry = _settings_entry(hass, hass_storage, "tuned_lead",
                            {"target": 18, "mode": "off", "lead_low": 2.3, "lead_medium": 3.0, "lead_high": 5.9},
                            minor=2)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][entry.entry_id]
    assert ctrl.values["lead_low"] == 2.3
    assert ctrl.values["lead_medium"] == 3.0
    assert ctrl.values["lead_high"] == 5.9
