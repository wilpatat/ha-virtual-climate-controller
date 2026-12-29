"""Physical setpoint override switch.

The former Power Control Enabled switch is now the Operating mode select. Keep learning
is a room setting since 0.10 (room_settings.py), not a switch per device."""
from homeassistant.components.switch import SwitchEntity
from .const import DOMAIN
from .names import TranslatedName
from .on_change import WriteOnChange

async def async_setup_entry(hass, entry, async_add_entities):
    ctrl = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([PhysicalOverride(ctrl)])


class PhysicalOverride(TranslatedName, WriteOnChange, SwitchEntity):
    _attr_should_poll = False
    _id_name = "Physical Setpoint Override Enabled"
    _attr_translation_key = "physical_override"
    def __init__(self, ctrl):
        self.ctrl = ctrl
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}_physical_override_enabled"
        self._attr_device_info = {"identifiers": {(DOMAIN, ctrl.entry.entry_id)}}
    @property
    def is_on(self):
        return self.ctrl.physical_override_enabled
    async def async_added_to_hass(self):
        self.async_on_remove(self.ctrl.subscribe(self._changed))
    async def async_turn_on(self, **kwargs):
        await self.ctrl.set_physical_override(True)
    async def async_turn_off(self, **kwargs):
        await self.ctrl.set_physical_override(False)
