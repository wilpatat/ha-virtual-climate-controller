"""Vloerverwarming: een eigenschap van elk apparaat, alleen voor de tekening (het icoon).

De eigenaar, 2026-12-26: "dit geldt voor elk apparaattype en is puur crafisch, maar het moet als
eigenschap in de Python-code staan voor later". Geen effect op de regeling.
"""
from homeassistant import data_entry_flow
from homeassistant.core import HomeAssistant

from custom_components.virtual_climate_controller.const import (
    BACKEND_SETPOINT,
    CONF_BACKEND_TYPE,
    CONF_FLOOR_HEATING,
    CONF_HEATER_ENTITY,
    DOMAIN,
)

from .conftest import SETPOINT_PHYSICAL, FakeSetpointThermostat


async def test_heater_flow_stores_floor_heating_when_ticked(hass: HomeAssistant, setpoint_thermostat: FakeSetpointThermostat):
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {CONF_BACKEND_TYPE: BACKEND_SETPOINT})
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_HEATER_ENTITY: SETPOINT_PHYSICAL, CONF_FLOOR_HEATING: True}
    )
    assert result["type"] == data_entry_flow.FlowResultType.CREATE_ENTRY
    assert result["data"][CONF_FLOOR_HEATING] is True


async def test_heater_flow_defaults_floor_heating_to_false(hass: HomeAssistant, setpoint_thermostat: FakeSetpointThermostat):
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {CONF_BACKEND_TYPE: BACKEND_SETPOINT})
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {CONF_HEATER_ENTITY: SETPOINT_PHYSICAL})
    assert result["type"] == data_entry_flow.FlowResultType.CREATE_ENTRY
    assert result["data"][CONF_FLOOR_HEATING] is False
