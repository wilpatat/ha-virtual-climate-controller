from homeassistant.components.climate import ClimateEntity, ClimateEntityFeature, HVACMode, HVACAction
from homeassistant.const import UnitOfTemperature, PRECISION_WHOLE, PRECISION_TENTHS
from homeassistant.core import callback
from .const import DOMAIN

async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([VirtualClimate(hass.data[DOMAIN][entry.entry_id])])

class VirtualClimate(ClimateEntity):
    _attr_should_poll = False
    _attr_supported_features = ClimateEntityFeature.TARGET_TEMPERATURE | ClimateEntityFeature.PRESET_MODE | ClimateEntityFeature.FAN_MODE
    _attr_hvac_modes = [HVACMode.OFF, HVACMode.AUTO, HVACMode.HEAT]
    _attr_preset_modes = ["comfort", "eco"]
    _attr_fan_modes = ["auto", "off", "low", "medium", "high"]
    _attr_native_temperature_unit = UnitOfTemperature.CELSIUS

    def __init__(self, ctrl):
        self.ctrl = ctrl
        self._attr_name = ctrl.name
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}"
        self._attr_device_info = {"identifiers": {(DOMAIN, ctrl.entry.entry_id)}, "name": ctrl.name, "manufacturer": "Custom", "model": "Virtual Climate"}

    async def async_added_to_hass(self):
        self.async_on_remove(self.ctrl.subscribe(self._updated))

    @callback
    def _updated(self):
        self.async_write_ha_state()

    @property
    def available(self):
        # Virtual intent remains visible when physical device is unavailable.
        return True

    @property
    def hvac_mode(self):
        return HVACMode(self.ctrl.mode)

    @property
    def hvac_action(self):
        # Public HVAC mode is an external request; physical firmware mode is not.
        if not self.ctrl.heating_permitted:
            return HVACAction.OFF
        physical = self.ctrl.physical
        if not self.ctrl.available or not physical or physical.state == "off":
            return HVACAction.IDLE
        action = physical.attributes.get("hvac_action")
        if action in ("heating", "idle", "off"):
            return HVACAction.HEATING if action == "heating" else HVACAction.IDLE
        # Fallback is an estimate, not measured electrical power.
        if self.ctrl.preset == "eco":
            return HVACAction.IDLE
        return HVACAction.HEATING if (
            self.ctrl.actual_power in ("low", "medium", "high")
            and self.ctrl.commanded in ("low", "medium", "high")
        ) else HVACAction.IDLE

    @property
    def extra_state_attributes(self):
        physical = self.ctrl.physical
        reported = physical.attributes.get("hvac_action") if physical else None
        return {
            "control_strategy": self.ctrl.control_strategy,
            "heating_permitted": self.ctrl.heating_permitted,
            "physical_hvac_mode": physical.state if physical else None,
            "heating_feedback_source": (
                "physical_hvac_action" if reported in ("heating", "idle", "off")
                else "estimated_from_fan_and_command"
            ),
        }

    @property
    def preset_mode(self): return self.ctrl.preset
    @property
    def fan_mode(self): return self.ctrl.fan
    @property
    def native_current_temperature(self): return self.ctrl.current
    @property
    def native_target_temperature(self): return self.ctrl.target
    def _physical_attr(self, key, default):
        state = self.ctrl.physical
        return state.attributes.get(key, default) if state else default

    @property
    def target_temperature_step(self):
        return self._physical_attr("target_temp_step", 1.0)

    @property
    def precision(self):
        # Use reported precision if provided; otherwise derive display precision
        # from the reported target step. Do not round internal control calculations.
        step = self.target_temperature_step
        return PRECISION_WHOLE if step >= 1 else PRECISION_TENTHS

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

    async def async_set_hvac_mode(self, hvac_mode): await self.ctrl.set_mode(str(hvac_mode))
    async def async_set_preset_mode(self, preset_mode): await self.ctrl.set_preset(preset_mode)
    async def async_set_fan_mode(self, fan_mode): await self.ctrl.set_fan(fan_mode)
