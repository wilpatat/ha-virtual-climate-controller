import voluptuous as vol
from homeassistant import config_entries
from homeassistant.helpers import selector
from .const import DOMAIN, CONF_HEATER_ENTITY

class EuromVirtualClimateConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1
    async def async_step_user(self, user_input=None):
        if user_input is not None:
            source = user_input[CONF_HEATER_ENTITY]
            await self.async_set_unique_id(source)
            self._abort_if_unique_id_configured()
            return self.async_create_entry(title=f"Virtual {source.split('.', 1)[1].replace('_', ' ').title()}", data=user_input)
        return self.async_show_form(step_id="user", data_schema=vol.Schema({vol.Required(CONF_HEATER_ENTITY): selector.EntitySelector(selector.EntitySelectorConfig(domain="climate"))}))
