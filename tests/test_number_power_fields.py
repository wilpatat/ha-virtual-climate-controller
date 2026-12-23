"""Which number entities a device gets, per backend_kind (bouwplan V18, 2026-12-23).

An electric heater with stages gets everything except the setpoint boost; a CV valve
(cv_zone) or CV thermostat (setpoint) gets nothing that only a heater with stages uses:
its stages and their power, the Watt-based power limit, the "reads too warm" lead,
its reading limit and House priority. The owner spotted this live first (the mock
radiator valve suddenly showed a "Stroom" settings category) and asked again in V18.
Entities an earlier version created for those keys are removed from the registry.
"""
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant.common import MockConfigEntry

from custom_components.virtual_climate_controller.const import (
    BACKEND_CV_ZONE,
    BACKEND_SETPOINT,
    BACKEND_STAGE,
    CONF_BACKEND_TYPE,
    CONF_HEATER_ENTITY,
    CONF_ZONE_ENTITIES,
    DOMAIN,
)
from custom_components.virtual_climate_controller.number import CV_ONLY_KEYS, SPECS, STAGE_ONLY_KEYS, applicable_keys
from custom_components.virtual_climate_controller.room_settings import ROOM_NUMBERS

from .conftest import CV_ZONE_PHYSICALS


def test_stage_backend_gets_everything_but_the_setpoint_boost():
    # Room settings (room_settings.py) are the room's, not an entity per device.
    assert applicable_keys(BACKEND_STAGE) == [k for k in SPECS if k != "anticipation_max" and k not in ROOM_NUMBERS]


def test_valve_and_thermostat_get_nothing_stage_only():
    for kind in (BACKEND_CV_ZONE, BACKEND_SETPOINT):
        keys = applicable_keys(kind)
        assert not set(keys) & set(STAGE_ONLY_KEYS), kind
        for kept in ("room_priority", "anticipation_max", "kp", "ki", "max_overshoot"):
            assert kept in keys, (kind, kept)
        assert not set(keys) & set(ROOM_NUMBERS), kind


def test_every_key_belongs_to_at_least_one_kind():
    assert set(STAGE_ONLY_KEYS) | set(CV_ONLY_KEYS) <= set(SPECS)
    assert not set(STAGE_ONLY_KEYS) & set(CV_ONLY_KEYS)


async def test_old_stage_entities_of_a_valve_leave_the_registry(hass: HomeAssistant, cv_zone_valves):
    registry = er.async_get(hass)
    entry = MockConfigEntry(domain=DOMAIN, title="Virtual CV zone", data={
        CONF_HEATER_ENTITY: CV_ZONE_PHYSICALS[0], CONF_ZONE_ENTITIES: CV_ZONE_PHYSICALS,
        CONF_BACKEND_TYPE: BACKEND_CV_ZONE})
    entry.add_to_hass(hass)
    # What an earlier version left behind for this valve.
    old = registry.async_get_or_create("number", DOMAIN, f"{DOMAIN}_{CV_ZONE_PHYSICALS[0]}_lead_low",
                                       config_entry=entry, suggested_object_id="old_lead_low")
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    assert registry.async_get(old.entity_id) is None
    numbers = {e.unique_id.removeprefix(f"{DOMAIN}_{CV_ZONE_PHYSICALS[0]}_")
               for e in er.async_entries_for_config_entry(registry, entry.entry_id) if e.domain == "number"}
    assert numbers == set(applicable_keys(BACKEND_CV_ZONE))
