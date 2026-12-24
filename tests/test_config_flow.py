"""Config flow: backend-type choice (PR3 of the CV-zone fasering).

See docs/design/cv-ketelsturing-opentherm.md: adding a new entry now asks
stage (fan-mode, e.g. Eurom), setpoint (e.g. a CV thermostat) or cv_zone
(one or more radiator valves in a room) first; existing entries (no
backend_type in their data) default to stage.
"""
from homeassistant.core import HomeAssistant
from homeassistant import data_entry_flow

from custom_components.virtual_climate_controller.const import (
    BACKEND_CV_ZONE,
    BACKEND_SETPOINT,
    BACKEND_STAGE,
    CONF_BACKEND_TYPE,
    CONF_HEATER_ENTITY,
    CONF_ZONE_ENTITIES,
    DOMAIN,
)

from .conftest import CV_ZONE_PHYSICALS, PHYSICAL, SETPOINT_PHYSICAL, FakeEurom, FakeSetpointThermostat


async def test_stage_flow_defaults_and_stores_backend_type(hass: HomeAssistant, eurom: FakeEurom):
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    assert result["type"] == data_entry_flow.FlowResultType.FORM
    assert result["step_id"] == "user"

    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_BACKEND_TYPE: BACKEND_STAGE}
    )
    assert result["step_id"] == "heater"

    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_HEATER_ENTITY: PHYSICAL}
    )
    assert result["type"] == data_entry_flow.FlowResultType.CREATE_ENTRY
    assert result["data"][CONF_BACKEND_TYPE] == BACKEND_STAGE
    assert result["data"][CONF_HEATER_ENTITY] == PHYSICAL


async def test_setpoint_flow_stores_backend_type(hass: HomeAssistant, setpoint_thermostat: FakeSetpointThermostat):
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_BACKEND_TYPE: BACKEND_SETPOINT}
    )
    assert result["step_id"] == "heater"

    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_HEATER_ENTITY: SETPOINT_PHYSICAL}
    )
    assert result["type"] == data_entry_flow.FlowResultType.CREATE_ENTRY
    assert result["data"][CONF_BACKEND_TYPE] == BACKEND_SETPOINT
    assert result["data"][CONF_HEATER_ENTITY] == SETPOINT_PHYSICAL


async def test_cv_zone_flow_stores_every_valve(hass: HomeAssistant, cv_zone_valves: list[FakeSetpointThermostat]):
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_BACKEND_TYPE: BACKEND_CV_ZONE}
    )
    assert result["step_id"] == "zone"

    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_ZONE_ENTITIES: CV_ZONE_PHYSICALS}
    )
    assert result["type"] == data_entry_flow.FlowResultType.CREATE_ENTRY
    assert result["data"][CONF_BACKEND_TYPE] == BACKEND_CV_ZONE
    assert result["data"][CONF_ZONE_ENTITIES] == CV_ZONE_PHYSICALS
    # The first valve also fills CONF_HEATER_ENTITY, for the single-entity
    # assumptions (availability, dashboard) the rest of Controller still has.
    assert result["data"][CONF_HEATER_ENTITY] == CV_ZONE_PHYSICALS[0]


async def test_existing_entry_without_backend_type_still_loads_as_stage(hass: HomeAssistant, controller):
    """An entry created before this PR has no backend_type key at all."""
    assert CONF_BACKEND_TYPE not in controller.entry.data
    assert controller.backend_kind == BACKEND_STAGE
    assert controller.setpoint_backend is None


async def test_cv_zone_flow_takes_the_name_from_the_form(hass: HomeAssistant, cv_zone_valves: list[FakeSetpointThermostat]):
    """V37 (24-12): the wizard's name field becomes the entry title; empty keeps the old title."""
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_BACKEND_TYPE: BACKEND_CV_ZONE}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_ZONE_ENTITIES: CV_ZONE_PHYSICALS, "name": "  Erker  "}
    )
    assert result["type"] == data_entry_flow.FlowResultType.CREATE_ENTRY
    assert result["title"] == "Erker"


async def test_heater_flow_title_is_ha_friendly_name_when_name_left_empty(hass: HomeAssistant, eurom: FakeEurom):
    hass.states.async_set(PHYSICAL, "off", {"friendly_name": "Demo kachel keuken"})
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {CONF_BACKEND_TYPE: BACKEND_STAGE})
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {CONF_HEATER_ENTITY: PHYSICAL})
    assert result["title"] == "Demo kachel keuken"


async def test_setpoint_flow_typed_name_wins_over_ha_friendly_name(hass: HomeAssistant, setpoint_thermostat: FakeSetpointThermostat):
    hass.states.async_set(SETPOINT_PHYSICAL, "heat", {"friendly_name": "Demo thermostaat"})
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {CONF_BACKEND_TYPE: BACKEND_SETPOINT})
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_HEATER_ENTITY: SETPOINT_PHYSICAL, "name": "Woonkamer thermostaat"})
    assert result["title"] == "Woonkamer thermostaat"
