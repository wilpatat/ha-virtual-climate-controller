import voluptuous as vol
from homeassistant import config_entries
from homeassistant.core import callback
from homeassistant.helpers import entity_registry as er, selector

from .const import (
    BACKEND_CV_ZONE,
    BACKEND_ELECTRIC_SETPOINT,
    CONF_FLOOR_HEATING,
    BACKEND_SETPOINT,
    BACKEND_STAGE,
    CONF_BACKEND_TYPE,
    CONF_HEATER_ENTITY,
    CONF_ROOM_SENSORS,
    CONF_ZONE_ENTITIES,
    DOMAIN,
)
from .sensor_check import sensor_used_elsewhere


class VirtualClimateConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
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
                options=[BACKEND_STAGE, BACKEND_SETPOINT, BACKEND_CV_ZONE, BACKEND_ELECTRIC_SETPOINT], translation_key=CONF_BACKEND_TYPE)
        )})
        return self.async_show_form(step_id="user", data_schema=schema)

    def _own_thermostats(self):
        """VCC's own thermostats: picking one as the heater would make VCC drive itself."""
        return [e.entity_id for e in er.async_get(self.hass).entities.values()
                if e.platform == DOMAIN and e.domain == "climate"]

    def _ha_title(self, entity_id):
        """De naam die Home Assistant aan dit apparaat geeft (friendly_name), of None."""
        state = self.hass.states.get(entity_id)
        name = str(state.attributes.get("friendly_name") or "").strip() if state else ""
        return name or None

    async def async_step_heater(self, user_input=None):
        if user_input is not None:
            source = user_input[CONF_HEATER_ENTITY]
            await self.async_set_unique_id(source)
            self._abort_if_unique_id_configured()
            data = {CONF_HEATER_ENTITY: source, CONF_BACKEND_TYPE: self._backend_type,
                    CONF_FLOOR_HEATING: bool(user_input.get(CONF_FLOOR_HEATING, False))}
            # Naam uit het formulier (de wizard vult die in); anders de naam uit Home Assistant.
            title = (user_input.get("name") or "").strip() or self._ha_title(source) or f"Virtual {source.split('.', 1)[1].replace('_', ' ').title()}"
            return self.async_create_entry(title=title, data=data)
        return self.async_show_form(step_id="heater", data_schema=vol.Schema({
            vol.Required(CONF_HEATER_ENTITY): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="climate", exclude_entities=self._own_thermostats())),
            vol.Optional("name"): str,
            vol.Optional(CONF_FLOOR_HEATING, default=False): bool,
        }))

    async def async_step_zone(self, user_input=None):
        """A CV zone: one or more valves, each driven with the same target."""
        if user_input is not None:
            sources = user_input[CONF_ZONE_ENTITIES]
            unique_id = "+".join(sorted(sources))
            await self.async_set_unique_id(unique_id)
            self._abort_if_unique_id_configured()
            data = {CONF_HEATER_ENTITY: sources[0], CONF_ZONE_ENTITIES: sources, CONF_BACKEND_TYPE: self._backend_type,
                    CONF_FLOOR_HEATING: bool(user_input.get(CONF_FLOOR_HEATING, False))}
            # V37 (24-12): een naam uit het formulier (de wizard vult die in) gaat voor de titel.
            title = (user_input.get("name") or "").strip() or self._ha_title(sources[0]) or f"Virtual {sources[0].split('.', 1)[1].replace('_', ' ').title()} zone"
            return self.async_create_entry(title=title, data=data)
        return self.async_show_form(step_id="zone", data_schema=vol.Schema({
            vol.Required(CONF_ZONE_ENTITIES): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="climate", multiple=True, exclude_entities=self._own_thermostats())),
            vol.Optional("name"): str,
            vol.Optional(CONF_FLOOR_HEATING, default=False): bool,
        }))

    @staticmethod
    @callback
    def async_get_options_flow(config_entry):
        return MeasuringOptionsFlow()


class MeasuringOptionsFlow(config_entries.OptionsFlow):
    """Room sensors (with per-sensor include, weight, correction). The outdoor source is the
    house's (VCC panel, House > Settings), not set per device (bouwplan V20)."""

    def __init__(self):
        self._choice = {}

    async def async_step_init(self, user_input=None):
        current = [s["entity_id"] for s in self._sensors()]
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
                return await self._finish([])
        schema = vol.Schema({
            vol.Optional(CONF_ROOM_SENSORS, default=current): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="sensor", device_class="temperature", multiple=True)),
        })
        return self.async_show_form(step_id="init", data_schema=schema, errors=errors,
                                    description_placeholders=placeholders or {"sensors": "", "heaters": ""})

    async def async_step_sensors(self, user_input=None):
        chosen = self._choice[CONF_ROOM_SENSORS]
        previous = {s["entity_id"]: s for s in self._sensors()}
        if user_input is not None:
            group = [{
                "entity_id": eid,
                "include": bool(user_input[f"{eid} include"]),
                "weight": float(user_input[f"{eid} weight"]),
                "correction": float(user_input[f"{eid} correction"]),
            } for eid in chosen]
            return await self._finish(group)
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

    def _controller(self):
        return self.hass.data.get(DOMAIN, {}).get(self.config_entry.entry_id)

    def _sensors(self):
        """The room's sensors: a room setting (room_settings.py), kept by the room."""
        ctrl = self._controller()
        if ctrl is not None:
            return ctrl.room_settings.get(CONF_ROOM_SENSORS) or []
        return self.config_entry.options.get(CONF_ROOM_SENSORS, []) or []

    async def _finish(self, group):
        options = {k: v for k, v in self.config_entry.options.items() if k != CONF_ROOM_SENSORS}
        ctrl = self._controller()
        if ctrl is None:
            # Not loaded: the options carry them until it starts and hands them to its room.
            options[CONF_ROOM_SENSORS] = group
        else:
            await ctrl.set_room_setting(CONF_ROOM_SENSORS, group)
        return self.async_create_entry(data=options)
