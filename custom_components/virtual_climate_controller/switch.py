"""Physical setpoint override switch.

The former Power Control Enabled switch is now the Operating mode select."""
from homeassistant.components.switch import SwitchEntity
from homeassistant.core import callback
from .const import DOMAIN

async def async_setup_entry(hass, entry, async_add_entities):
    ctrl = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([PhysicalOverride(ctrl), KeepLearning(ctrl)])


class KeepLearning(SwitchEntity):
    """Off freezes what VCC learned (loss number and heater lead); the frozen values stay in use."""
    _attr_should_poll = False
    _attr_name = "Keep learning"
    _attr_icon = "mdi:school"
    def __init__(self, ctrl):
        self.ctrl = ctrl
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}_keep_learning"
        self._attr_device_info = {"identifiers": {(DOMAIN, ctrl.entry.entry_id)}}
    @property
    def is_on(self):
        return self.ctrl.keep_learning
    async def async_added_to_hass(self):
        self.async_on_remove(self.ctrl.subscribe(self._changed))
    @callback
    def _changed(self):
        self.async_write_ha_state()
    async def async_turn_on(self, **kwargs):
        await self.ctrl.set_keep_learning(True)
    async def async_turn_off(self, **kwargs):
        await self.ctrl.set_keep_learning(False)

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
