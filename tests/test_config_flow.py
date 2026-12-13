"""Config flow: backend-type choice (PR3 of the CV-zone fasering).

See docs/design/cv-ketelsturing-opentherm.md: adding a new entry now asks
stage (fan-mode, e.g. Eurom) or setpoint (e.g. a CV thermostat) first;
existing entries (no backend_type in their data) default to stage.
"""
from homeassistant.core import HomeAssistant
from homeassistant import data_entry_flow

from custom_components.virtual_climate_controller.const import (
    BACKEND_SETPOINT,
    BACKEND_STAGE,
    CONF_BACKEND_TYPE,
    CONF_HEATER_ENTITY,
    DOMAIN,
)

from .conftest import PHYSICAL, SETPOINT_PHYSICAL, FakeEurom, FakeSetpointThermostat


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


async def test_existing_entry_without_backend_type_still_loads_as_stage(hass: HomeAssistant, controller):
    """An entry created before this PR has no backend_type key at all."""
    assert CONF_BACKEND_TYPE not in controller.entry.data
    assert controller.backend_kind == BACKEND_STAGE
    assert controller.setpoint_backend is None
