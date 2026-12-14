import voluptuous as vol
from homeassistant import config_entries
from homeassistant.core import callback
from homeassistant.helpers import selector

from .const import (
    BACKEND_CV_ZONE,
    BACKEND_SETPOINT,
    BACKEND_STAGE,
    CONF_BACKEND_TYPE,
    CONF_HEATER_ENTITY,
    CONF_OUTDOOR_SENSOR,
    CONF_OUTDOOR_WEATHER,
    CONF_ROOM,
    CONF_ROOM_SENSORS,
    CONF_ZONE_ENTITIES,
    DOMAIN,
)
from .sensor_check import sensor_used_elsewhere


class EuromVirtualClimateConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1

    def __init__(self):
        self._backend_type = BACKEND_STAGE

    async def async_step_user(self, user_input=None):
        """Choose stage (fan-mode, e.g. Eurom), setpoint (e.g. a CV thermostat),
        or cv_zone (one or more radiator valves in a room, same target, no
        master/slave; see docs/design/cv-ketelsturing-opentherm.md).
        """
        if user_input is not None:
            self._backend_type = user_input[CONF_BACKEND_TYPE]
            if self._backend_type == BACKEND_CV_ZONE:
                return await self.async_step_zone()
            return await self.async_step_heater()
        schema = vol.Schema({vol.Required(CONF_BACKEND_TYPE, default=BACKEND_STAGE): selector.SelectSelector(
            selector.SelectSelectorConfig(
                options=[BACKEND_STAGE, BACKEND_SETPOINT, BACKEND_CV_ZONE], translation_key=CONF_BACKEND_TYPE)
        )})
        return self.async_show_form(step_id="user", data_schema=schema)

    async def async_step_heater(self, user_input=None):
        if user_input is not None:
            source = user_input[CONF_HEATER_ENTITY]
            await self.async_set_unique_id(source)
            self._abort_if_unique_id_configured()
            data = {CONF_HEATER_ENTITY: source, CONF_BACKEND_TYPE: self._backend_type, CONF_ROOM: (user_input.get(CONF_ROOM) or "").strip()}
            return self.async_create_entry(title=f"Virtual {source.split('.', 1)[1].replace('_', ' ').title()}", data=data)
        return self.async_show_form(step_id="heater", data_schema=vol.Schema({
            vol.Required(CONF_HEATER_ENTITY): selector.EntitySelector(selector.EntitySelectorConfig(domain="climate")),
            vol.Optional(CONF_ROOM): selector.TextSelector(),
        }))

    async def async_step_zone(self, user_input=None):
        """A CV zone: one or more valves, each driven with the same target."""
        if user_input is not None:
            sources = user_input[CONF_ZONE_ENTITIES]
            unique_id = "+".join(sorted(sources))
            await self.async_set_unique_id(unique_id)
            self._abort_if_unique_id_configured()
            data = {CONF_HEATER_ENTITY: sources[0], CONF_ZONE_ENTITIES: sources, CONF_BACKEND_TYPE: self._backend_type, CONF_ROOM: (user_input.get(CONF_ROOM) or "").strip()}
            title = f"Virtual {sources[0].split('.', 1)[1].replace('_', ' ').title()} zone"
            return self.async_create_entry(title=title, data=data)
        return self.async_show_form(step_id="zone", data_schema=vol.Schema({
            vol.Required(CONF_ZONE_ENTITIES): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="climate", multiple=True)),
            vol.Optional(CONF_ROOM): selector.TextSelector(),
        }))

    @staticmethod
    @callback
    def async_get_options_flow(config_entry):
        return MeasuringOptionsFlow()


class MeasuringOptionsFlow(config_entries.OptionsFlow):
    """Room sensors (with per-sensor include, weight, correction) and outdoor sources."""

    def __init__(self):
        self._choice = {}

    async def async_step_init(self, user_input=None):
        options = self.config_entry.options
        current = [s["entity_id"] for s in options.get(CONF_ROOM_SENSORS, [])]
        errors, placeholders = {}, {}
        if user_input is not None:
            shared = sensor_used_elsewhere(self.hass, self.config_entry.entry_id, user_input.get(CONF_ROOM_SENSORS))
            if shared:
                # One sensor, one room: another VCC heater already regulates on it.
                errors[CONF_ROOM_SENSORS] = "sensor_shared"
                placeholders = {"sensors": ", ".join(sorted(shared)), "heaters": ", ".join(sorted(set(shared.values())))}
                current = list(user_input.get(CONF_ROOM_SENSORS) or [])
            else:
                self._choice = user_input
                if user_input.get(CONF_ROOM_SENSORS):
                    return await self.async_step_sensors()
                return self._finish([])
        defaults = {
            CONF_ROOM_SENSORS: current,
            CONF_OUTDOOR_WEATHER: options.get(CONF_OUTDOOR_WEATHER),
            CONF_OUTDOOR_SENSOR: options.get(CONF_OUTDOOR_SENSOR),
        }
        schema = vol.Schema({
            vol.Optional(CONF_ROOM_SENSORS, default=defaults[CONF_ROOM_SENSORS]): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="sensor", device_class="temperature", multiple=True)),
            vol.Optional(CONF_OUTDOOR_WEATHER, description={"suggested_value": defaults[CONF_OUTDOOR_WEATHER]}):
                selector.EntitySelector(selector.EntitySelectorConfig(domain="weather")),
            vol.Optional(CONF_OUTDOOR_SENSOR, description={"suggested_value": defaults[CONF_OUTDOOR_SENSOR]}):
                selector.EntitySelector(selector.EntitySelectorConfig(domain="sensor", device_class="temperature")),
        })
        return self.async_show_form(step_id="init", data_schema=schema, errors=errors,
                                    description_placeholders=placeholders or {"sensors": "", "heaters": ""})

    async def async_step_sensors(self, user_input=None):
        chosen = self._choice[CONF_ROOM_SENSORS]
        previous = {s["entity_id"]: s for s in self.config_entry.options.get(CONF_ROOM_SENSORS, [])}
        if user_input is not None:
            group = [{
                "entity_id": eid,
                "include": bool(user_input[f"{eid} include"]),
                "weight": float(user_input[f"{eid} weight"]),
                "correction": float(user_input[f"{eid} correction"]),
            } for eid in chosen]
            return self._finish(group)
        fields = {}
        for eid in chosen:
            old = previous.get(eid, {})
            fields[vol.Required(f"{eid} include", default=old.get("include", True))] = selector.BooleanSelector()
            fields[vol.Required(f"{eid} weight", default=old.get("weight", 1.0))] = selector.NumberSelector(
                selector.NumberSelectorConfig(min=0, max=10, step=0.1, mode=selector.NumberSelectorMode.BOX))
            fields[vol.Required(f"{eid} correction", default=old.get("correction", 0.0))] = selector.NumberSelector(
                selector.NumberSelectorConfig(min=-5, max=5, step=0.1, unit_of_measurement="°C",
                                              mode=selector.NumberSelectorMode.BOX))
        return self.async_show_form(step_id="sensors", data_schema=vol.Schema(fields))

    def _finish(self, group):
        return self.async_create_entry(data={
            CONF_ROOM_SENSORS: group,
            CONF_OUTDOOR_WEATHER: self._choice.get(CONF_OUTDOOR_WEATHER),
            CONF_OUTDOOR_SENSOR: self._choice.get(CONF_OUTDOOR_SENSOR),
        })
