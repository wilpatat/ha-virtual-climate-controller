from homeassistant.helpers import entity_registry as er

from .const import DOMAIN
from .controller import Controller
from .panel import async_remove_panel_if_unused, async_setup_panel

PLATFORMS = ["climate", "number", "sensor", "select", "switch"]

# Entities that no longer exist. Power Control Enabled became the
# Operating mode select in 0.7.0.
REMOVED_ENTITIES = (("switch", "power_control_enabled"),)


async def async_setup_entry(hass, entry):
    controller = Controller(hass, entry)
    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = controller
    _remove_old_entities(hass, controller.source)
    await controller.start()
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await async_setup_panel(hass)
    return True


def _remove_old_entities(hass, source):
    registry = er.async_get(hass)
    for platform, key in REMOVED_ENTITIES:
        entity_id = registry.async_get_entity_id(platform, DOMAIN, f"{DOMAIN}_{source}_{key}")
        if entity_id:
            registry.async_remove(entity_id)


async def async_unload_entry(hass, entry):
    ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if ok:
        hass.data[DOMAIN].pop(entry.entry_id).stop()
        async_remove_panel_if_unused(hass)
    return ok
