"""Virtual climate entity: a plain heating thermostat for Smart Heating Control.

Off, Heat and Auto, a target temperature, the current temperature and an honest
hvac_action, like any heating thermostat. The fan mode is Manual power
(auto lets VCC choose the stage); Smart Heating Control does not use fan modes.
Operating mode (learning, band, Eco, passthrough) stays a separate setting.

The fan-mode/Auto shape above is specific to the **stage** backend (a
fan-mode heater such as a Eurom). A **setpoint** or **cv_zone** backend (a
CV thermostat or one or more radiator valves) has no fan stages at all, so
it is presented the way such a device actually looks in Home Assistant:
just Off/Heat and a target temperature, no fan-mode selector and no
stage-specific attributes. See docs/design/cv-ketelsturing-opentherm.md.
"""
from homeassistant.components.climate import (
    ClimateEntity,
    ClimateEntityFeature,
    HVACAction,
    HVACMode,
)
from homeassistant.const import PRECISION_TENTHS, UnitOfTemperature
from homeassistant.core import callback
from homeassistant.util import slugify

from .const import BACKEND_STAGE, DOMAIN, IDLE_SETPOINT_GAP
from .ha_compat import CLIMATE_NATIVE_TEMPERATURES
from .controller import MANUAL_POWERS

HEATING_STAGES = ("low", "medium", "high")


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([VirtualClimate(hass.data[DOMAIN][entry.entry_id])])


class VirtualClimate(ClimateEntity):
    _attr_should_poll = False
    # The temperature names Home Assistant knows (see ha_compat.py); the values come
    # from _room_temperature()/_target() below either way.
    if CLIMATE_NATIVE_TEMPERATURES:
        _attr_native_temperature_unit = UnitOfTemperature.CELSIUS
    else:
        _attr_temperature_unit = UnitOfTemperature.CELSIUS

    def __init__(self, ctrl):
        self.ctrl = ctrl
        self._attr_name = ctrl.name
        # De entity_id krijgt het voorvoegsel "virtual_" (zoals de bestaande VCC-entiteiten), zodat hij nooit
        # botst met de bron-kachel die dezelfde naam heeft; de naam zelf (wat de app toont) blijft gelijk.
        # Setting entity_id is what Home Assistant uses for a new entity; one that is registered
        # already keeps its own id.
        plain = ctrl.name[4:] if ctrl.name.lower().startswith("vcc ") else ctrl.name
        self.entity_id = f"climate.{slugify(plain if plain.lower().startswith('virtual') else f'virtual {plain}')}"
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}"
        self._attr_device_info = {
            "identifiers": {(DOMAIN, ctrl.entry.entry_id)},
            "name": ctrl.name,
            "manufacturer": "Custom",
            "model": "Virtual Climate",
        }

    async def async_added_to_hass(self):
        self.async_on_remove(self.ctrl.subscribe(self._updated))

    @callback
    def _updated(self):
        self.async_write_ha_state()

    @property
    def available(self):
        # The thermostat stays operable; an offline Eurom is shown in diagnostics.
        return True

    @property
    def _is_stage(self):
        return self.ctrl.backend_kind == BACKEND_STAGE

    @property
    def supported_features(self):
        features = (
            ClimateEntityFeature.TARGET_TEMPERATURE
            | ClimateEntityFeature.TURN_ON
            | ClimateEntityFeature.TURN_OFF
        )
        if self._is_stage:
            features |= ClimateEntityFeature.FAN_MODE
        return features

    @property
    def hvac_modes(self):
        return [HVACMode.OFF, HVACMode.AUTO] if self._is_stage else [HVACMode.OFF, HVACMode.HEAT]

    @property
    def hvac_mode(self):
        if self.ctrl.mode == "off":
            return HVACMode.OFF
        return HVACMode.AUTO if self._is_stage else HVACMode.HEAT

    @property
    def hvac_action(self):
        """Off when switched off; Heating only while the Eurom reports a heating stage."""
        if self.ctrl.mode == "off":
            return HVACAction.OFF
        physical = self.ctrl.physical
        zone = getattr(self.ctrl, "zone_entities", None)
        if not self.ctrl.available or physical is None or (physical.state == "off" and not zone):
            return HVACAction.IDLE
        if not self._is_stage:
            # Setpoint/cv_zone devices (a plain CV thermostat or a radiator
            # valve) don't report their own hvac_action or fan stage, so
            # there is no physical feedback to read here: derive it directly
            # from what _evaluate_setpoint/_evaluate_cv_zone just decided
            # (see controller.py), not from the stage-only fallback below.
            zones = getattr(self.ctrl, "zone_entities", None) or [self.ctrl.source]
            states = [self.hass.states.get(entity_id) for entity_id in zones]
            d = self.ctrl.delta
            wanted = self.ctrl.heating_permitted and d is not None and d > 0
            # Each valve by what it says itself; one that reports nothing by what VCC asks of it.
            heating = any(
                s.attributes["hvac_action"] in ("heating", "preheating") if s.attributes.get("hvac_action") else wanted
                for s in states if s is not None and s.state not in ("off", "unavailable", "unknown"))
            return HVACAction.HEATING if heating else HVACAction.IDLE
        reported = physical.attributes.get("hvac_action")
        if reported in ("heating", "idle", "off"):
            return HVACAction.HEATING if reported == "heating" else HVACAction.IDLE
        if self.ctrl.actual_power not in HEATING_STAGES:
            return HVACAction.IDLE
        setpoint = physical.attributes.get("temperature")
        measured = physical.attributes.get("current_temperature")
        gap = IDLE_SETPOINT_GAP.get(self.hass.config.units.temperature_unit, 5.0)
        if isinstance(setpoint, (int, float)) and isinstance(measured, (int, float)) and measured - setpoint >= gap:
            return HVACAction.IDLE
        return HVACAction.HEATING

    @property
    def extra_state_attributes(self):
        physical = self.ctrl.physical
        attrs = {
            "operating_mode": self.ctrl.operating_mode,
            "hand_control_until": self.ctrl.hold_until.isoformat() if self.ctrl.hold_until else None,
            "room_temperature_source": self.ctrl.measurement.room_source,
            "heater_reading": self.ctrl.current,
            "physical_hvac_mode": physical.state if physical else None,
        }
        if self._is_stage:
            reported = physical.attributes.get("hvac_action") if physical else None
            attrs["manual_power"] = self.ctrl.fan
            attrs["heating_feedback_source"] = (
                "physical_hvac_action"
                if reported in ("heating", "idle", "off")
                else "physical_fan_stage"
            )
        if self.ctrl.zone_entities is not None:
            attrs["zone_entities"] = list(self.ctrl.zone_entities)
            overrides = self.ctrl.cv_zone_backend.manual_overrides if self.ctrl.cv_zone_backend else {}
            attrs["manual_overrides"] = {source: list(value) for source, value in overrides.items()}
        return attrs

    @property
    def fan_modes(self):
        return list(MANUAL_POWERS) if self._is_stage else None

    @property
    def fan_mode(self):
        return self.ctrl.fan if self._is_stage else None

    async def async_set_fan_mode(self, fan_mode):
        if self._is_stage:
            await self.ctrl.set_fan(fan_mode)

    def _room_temperature(self):
        room = self.ctrl.room_temperature
        return round(room, 1) if room is not None else None

    def _target(self):
        return self.ctrl.target

    if CLIMATE_NATIVE_TEMPERATURES:
        @property
        def native_current_temperature(self):
            return self._room_temperature()

        @property
        def native_target_temperature(self):
            return self._target()
    else:
        @property
        def current_temperature(self):
            return self._room_temperature()

        @property
        def target_temperature(self):
            return self._target()

    def _physical_attr(self, key, default):
        state = self.ctrl.physical
        return state.attributes.get(key, default) if state else default

    @property
    def target_temperature_step(self):
        # In passthrough the target goes to the Eurom, so use its step.
        # Otherwise the target is internal only and half degrees are allowed.
        if not self.ctrl.power_control_enabled:
            return self._physical_attr("target_temp_step", 1.0)
        return 0.5

    @property
    def precision(self):
        # The room temperature is estimated or averaged to a tenth of a degree.
        return PRECISION_TENTHS

    @property
    def min_temp(self):
        return self._physical_attr("min_temp", 5)

    @property
    def max_temp(self):
        return self._physical_attr("max_temp", 35)

    async def async_set_temperature(self, **kwargs):
        temperature = kwargs.get("temperature")
        mode = kwargs.get("hvac_mode")
        if temperature is None and mode is None:
            return
        await self.ctrl.set_climate_request(
            temperature=temperature,
            hvac_mode=str(mode) if mode is not None else None,
        )

    async def async_set_hvac_mode(self, hvac_mode):
        await self.ctrl.set_mode(str(hvac_mode))

    async def async_turn_on(self):
        await self.ctrl.set_mode("auto")

    async def async_turn_off(self):
        await self.ctrl.set_mode("off")
