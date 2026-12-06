"""Switch between 1:1 passthrough and custom power control."""
from homeassistant.components.switch import SwitchEntity
from homeassistant.core import callback
from .const import DOMAIN

async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([PowerControl(hass.data[DOMAIN][entry.entry_id]), PhysicalOverride(hass.data[DOMAIN][entry.entry_id])])

class PowerControl(SwitchEntity):
    _attr_should_poll = False
    _attr_name = "Power Control Enabled"
    def __init__(self, ctrl):
        self.ctrl = ctrl
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}_power_control_enabled"
        self._attr_device_info = {"identifiers": {(DOMAIN, ctrl.entry.entry_id)}}
    @property
    def is_on(self):
        return self.ctrl.power_control_enabled
    async def async_added_to_hass(self):
        self.async_on_remove(self.ctrl.subscribe(self._changed))
    @callback
    def _changed(self):
        self.async_write_ha_state()
    async def async_turn_on(self, **kwargs):
        await self.ctrl.set_power_control(True)
    async def async_turn_off(self, **kwargs):
        await self.ctrl.set_power_control(False)

class PhysicalOverride(SwitchEntity):
    _attr_should_poll = False
    _attr_name = "Physical Setpoint Override Enabled"
    def __init__(self, ctrl):
        self.ctrl = ctrl
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}_physical_override_enabled"
        self._attr_device_info = {"identifiers": {(DOMAIN, ctrl.entry.entry_id)}}
    @property
    def is_on(self):
        return self.ctrl.physical_override_enabled
    async def async_added_to_hass(self):
        self.async_on_remove(self.ctrl.subscribe(self._changed))
    @callback
    def _changed(self):
        self.async_write_ha_state()
    async def async_turn_on(self, **kwargs):
        await self.ctrl.set_physical_override(True)
    async def async_turn_off(self, **kwargs):
        await self.ctrl.set_physical_override(False)
