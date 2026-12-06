from homeassistant.components.select import SelectEntity
from homeassistant.core import callback
from .const import DOMAIN

async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([LoggingLevel(hass.data[DOMAIN][entry.entry_id])])

class LoggingLevel(SelectEntity):
    _attr_should_poll = False
    _attr_name = "Logging level"
    _attr_options = ["basis", "detail", "debug"]
    def __init__(self, ctrl):
        self.ctrl = ctrl
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}_logging_level"
        self._attr_device_info = {"identifiers": {(DOMAIN, ctrl.entry.entry_id)}}
        # Config category helps HA place diagnostics/settings apart from controls.
        from homeassistant.helpers.entity import EntityCategory
        self._attr_entity_category = EntityCategory.CONFIG
    @property
    def current_option(self): return self.ctrl.log_level
    async def async_added_to_hass(self): self.async_on_remove(self.ctrl.subscribe(self._changed))
    @callback
    def _changed(self): self.async_write_ha_state()
    async def async_select_option(self, option): await self.ctrl.set_log_level(option)
