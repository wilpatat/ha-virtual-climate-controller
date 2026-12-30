"""Reset VCC's own learned values (never Smart Heating Control's)."""
from homeassistant.components.button import ButtonEntity
from homeassistant.helpers.entity import EntityCategory

from .const import DOMAIN
from .names import TranslatedName


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([ResetLearning(hass.data[DOMAIN][entry.entry_id])])


class ResetLearning(TranslatedName, ButtonEntity):
    _id_name = "Reset learned values"
    _attr_translation_key = "reset_learning"
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, ctrl):
        self.ctrl = ctrl
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}_reset_learning"
        self._attr_device_info = {"identifiers": {(DOMAIN, ctrl.entry.entry_id)}}

    async def async_press(self):
        await self.ctrl.reset_learning()
