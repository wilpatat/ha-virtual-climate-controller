from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import entity_registry as er

from .const import CONF_ROOM, DOMAIN
from .controller import Controller
from .room import Room, room_key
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
    return True


async def async_setup_entry(hass, entry):
    controller = Controller(hass, entry)
    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = controller
    _remove_old_entities(hass, controller.source)
    await controller.start()
    _join_room(hass, controller, entry)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await async_setup_panel(hass)
    await async_start_heater(hass, controller)
    entry.async_on_unload(entry.add_update_listener(_options_updated))
    return True


def _join_room(hass, controller, entry):
    """A non-empty CONF_ROOM groups this device with its siblings; see room.py.
    An empty/absent room is today's standalone behavior, unchanged."""
    key = room_key(entry.data.get(CONF_ROOM))
    if not key:
        return
    rooms = hass.data.setdefault(f"{DOMAIN}_rooms", {})
    rooms.setdefault(key, Room(entry.data.get(CONF_ROOM))).add(controller)


def _leave_room(hass, controller, entry):
    key = room_key(entry.data.get(CONF_ROOM))
    if not key:
        return
    rooms = hass.data.get(f"{DOMAIN}_rooms", {})
    room = rooms.get(key)
    if room is None:
        return
    room.remove(controller)
    if room.empty:
        del rooms[key]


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
        _leave_room(hass, controller, entry)
        await controller.stop()
        await async_unload_heater(hass, entry.entry_id)
    return ok


async def async_remove_entry(hass, entry):
    """The heater is removed: its Repairs issues go with it."""
    clear_issues(hass, entry)
