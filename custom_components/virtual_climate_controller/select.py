"""Configuration selects: logging level, operating mode and manual power stage.

Operating mode and manual power used to be the climate entity's preset and fan
mode. They are kept off the thermostat so Smart Heating Control only sees a
plain heating thermostat.
"""
from homeassistant.components.select import SelectEntity
from homeassistant.helpers.entity import EntityCategory

from .const import DOMAIN
from .controller import OPERATING_MODES, manual_power_options
from .names import TranslatedName
from .on_change import WriteOnChange


async def async_setup_entry(hass, entry, async_add_entities):
    ctrl = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([LoggingLevel(ctrl), OperatingMode(ctrl), ManualPower(ctrl)])


class _ControllerSelect(TranslatedName, WriteOnChange, SelectEntity):
    _attr_should_poll = False
    _attr_entity_category = EntityCategory.CONFIG
    _key = ""

    def __init__(self, ctrl):
        self.ctrl = ctrl
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}_{self._key}"
        self._attr_device_info = {"identifiers": {(DOMAIN, ctrl.entry.entry_id)}}

    async def async_added_to_hass(self):
        self.async_on_remove(self.ctrl.subscribe(self._changed))


class LoggingLevel(_ControllerSelect):
    _id_name = "Logging level"
    _attr_translation_key = "logging_level"
    _attr_options = ["basis", "detail", "debug"]
    _key = "logging_level"

    @property
    def current_option(self):
        return self.ctrl.log_level

    async def async_select_option(self, option):
        await self.ctrl.set_log_level(option)


class OperatingMode(_ControllerSelect):
    """How VCC reaches the thermostat target."""

    _id_name = "Operating mode"
    _attr_translation_key = "operating_mode"
    _attr_options = list(OPERATING_MODES)
    _attr_extra_state_attributes = {
        "description": "learning: band control plus the learned advice, mixed by the intervention factor (0 % = band control only). "
        "band: VCC chooses Low, Medium or High from the temperature difference. "
        "eco: the heater's own Eco preset controls power. "
        "passthrough: the virtual thermostat is forwarded 1:1 to the heater.",
    }
    _key = "operating_mode"

    @property
    def current_option(self):
        return self.ctrl.operating_mode

    async def async_select_option(self, option):
        await self.ctrl.set_operating_mode(option)


class ManualPower(_ControllerSelect):
    """Temporary fixed power stage; returns to automatic after the expiry time.
    Low/Medium/High only for backend_kind "stage" - see manual_power_options()."""

    _id_name = "Manual power"
    _attr_translation_key = "manual_power"
    _attr_extra_state_attributes = {
        "description": "auto lets VCC choose the stage. Low, Medium, High or Off hold that stage "
        "until the manual power expiry time passes.",
    }
    _key = "manual_power"

    def __init__(self, ctrl):
        super().__init__(ctrl)
        self._attr_options = list(manual_power_options(ctrl.backend_kind))

    @property
    def current_option(self):
        return self.ctrl.fan

    @property
    def extra_state_attributes(self):
        return {
            **self._attr_extra_state_attributes,
            "expires": self.ctrl.fan_expires.isoformat() if self.ctrl.fan_expires else None,
        }

    async def async_select_option(self, option):
        await self.ctrl.set_fan(option)
