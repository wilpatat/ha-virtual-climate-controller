from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er

from .const import DOMAIN
from .controller import Controller
from .panel_data import room_area
from .room import Room
from .sensor_check import clear_issues
from . import dashboard
from .panel import async_setup_panel, async_start_heater, async_unload_heater

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

PLATFORMS = ["button", "climate", "number", "sensor", "select", "switch"]

# Entities that no longer exist. Power Control Enabled became the
# Operating mode select in 0.7.0.
REMOVED_ENTITIES = (("switch", "power_control_enabled"),)


async def async_setup(hass, config):
    """Actions that work for all heaters at once."""
    dashboard.async_register(hass)
    await dashboard.async_check_versions(hass)
    if not hass.data.get(f"{DOMAIN}_room_listener"):
        # One listener for every heater: a room is the Home Assistant Area of
        # its VCC device (the same one the panel's room picker sets, see
        # panel_settings.ws_set_area), not a separate field, so this is the
        # one place a room assignment can change after setup. See room.py.
        hass.data[f"{DOMAIN}_room_listener"] = hass.bus.async_listen(
            dr.EVENT_DEVICE_REGISTRY_UPDATED, lambda event: _sync_rooms(hass))
    return True


async def async_setup_entry(hass, entry):
    controller = Controller(hass, entry)
    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = controller
    _remove_old_entities(hass, controller.source)
    await controller.start()
    _sync_rooms(hass)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await async_setup_panel(hass)
    await async_start_heater(hass, controller)
    entry.async_on_unload(entry.add_update_listener(_options_updated))
    return True


def _sync_rooms(hass):
    """Rebuild every VCC-room from scratch, grouping the currently loaded
    controllers by their Home Assistant Area (empty/no area = standalone,
    today's behavior, unchanged). Cheap enough to rerun on every device
    registry change: there are only ever a handful of VCC devices."""
    rooms = {}
    for controller in hass.data.get(DOMAIN, {}).values():
        if not hasattr(controller, "source"):
            continue
        area_id = room_area(hass, controller)
        if not area_id:
            controller.room = None
            continue
        rooms.setdefault(area_id, Room(area_id)).add(controller)
    hass.data[f"{DOMAIN}_rooms"] = rooms


async def _options_updated(hass, entry):
    """New room or outdoor sensors: reload so measuring starts with them."""
    await hass.config_entries.async_reload(entry.entry_id)


def _remove_old_entities(hass, source):
    registry = er.async_get(hass)
    for platform, key in REMOVED_ENTITIES:
        entity_id = registry.async_get_entity_id(platform, DOMAIN, f"{DOMAIN}_{source}_{key}")
        if entity_id:
            registry.async_remove(entity_id)


async def async_unload_entry(hass, entry):
    ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if ok:
        controller = hass.data[DOMAIN].pop(entry.entry_id)
        await controller.stop()
        _sync_rooms(hass)
        await async_unload_heater(hass, entry.entry_id)
    return ok


async def async_remove_entry(hass, entry):
    """The heater is removed: its Repairs issues go with it."""
    clear_issues(hass, entry)
