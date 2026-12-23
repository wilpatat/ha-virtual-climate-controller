from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er

from .const import DOMAIN
from .controller import Controller
from .house import adopt_device_outdoor, async_get_house
from .room_settings import harmonize, push_sensors
from .sensor import HOT_WATER_HOST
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
        async def _on_device_registry_updated(event):
            await _sync_rooms(hass)
        hass.data[f"{DOMAIN}_room_listener"] = hass.bus.async_listen(
            dr.EVENT_DEVICE_REGISTRY_UPDATED, _on_device_registry_updated)
    return True


async def async_setup_entry(hass, entry):
    house = await async_get_house(hass)  # loaded once, before any device needs its outdoor source
    # Before the update listener below exists, so moving an old per-device outdoor source
    # to the house does not reload this entry while it sets up.
    await adopt_device_outdoor(hass, entry, house)
    controller = Controller(hass, entry)
    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = controller
    _remove_old_entities(hass, controller.source)
    await controller.start()
    await _sync_rooms(hass)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await async_setup_panel(hass)
    await async_start_heater(hass, controller)
    house.start_hot_water_tracking(hass)
    house.start_power_tracking(hass)
    entry.async_on_unload(entry.add_update_listener(_options_updated))
    return True


async def _sync_rooms(hass):
    """Regroup the currently loaded controllers by their Home Assistant Area
    (empty/no area = standalone, today's behavior, unchanged). Reuses the
    existing Room for an Area that already has one, so its shared learner
    (loaded once, see room.py) survives an unrelated device-registry change
    or another entry's reload - only a room with no members left is dropped."""
    existing = hass.data.get(f"{DOMAIN}_rooms", {})
    for room in existing.values():
        room.members = []  # recomputed below; the Room object (and its loaded learner) is kept
    rooms = {}
    for controller in hass.data.get(DOMAIN, {}).values():
        if not hasattr(controller, "source"):
            continue
        area_id = room_area(hass, controller)
        if not area_id:
            controller.room = None
            controller.learner = controller._own_learner
            continue
        rooms.setdefault(area_id, existing.get(area_id) or Room(area_id)).add(controller)
    hass.data[f"{DOMAIN}_rooms"] = rooms
    for room in rooms.values():
        await room.ensure_loaded(hass)
        await room.seed_from_members(hass)
        # One value per room for the room's own settings (room_settings.py, bouwplan V23):
        # a device that joins, or differs after the update, takes the room's, with a notice.
        await harmonize(hass, room)


async def _options_updated(hass, entry):
    """New room sensors: the rest of the room takes the same list (room_settings.py), and
    this entry reloads so measuring starts with them."""
    ctrl = hass.data.get(DOMAIN, {}).get(entry.entry_id)
    if ctrl is not None:
        push_sensors(hass, ctrl)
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
        await _sync_rooms(hass)
        await async_unload_heater(hass, entry.entry_id)
        if not hass.data[DOMAIN]:
            # Last device gone: stop counting tapwater (a reload starts it again).
            house = await async_get_house(hass)
            house.stop_hot_water_tracking(hass)
            house.stop_power_tracking()
        if hass.data.get(HOT_WATER_HOST) == entry.entry_id:
            hass.data.pop(HOT_WATER_HOST)
    return ok


# This device's own Store files (settings, learned, forecasts, decision log, SHC log).
# Not the room's learned file (room.py): other devices in the room share it, and a
# device added there later starts from it.
ENTRY_STORE_SUFFIXES = ("", "_learned", "_forecasts", "_regelpad", "_shc")


async def async_remove_entry(hass, entry):
    """The heater is removed: its Repairs issues and its own stored files go with it.

    Before the pre-beta review (2026-12-23) the Store files stayed behind in .storage
    after a removal - the decision log alone can be several MB."""
    from homeassistant.helpers.storage import Store

    clear_issues(hass, entry)
    for suffix in ENTRY_STORE_SUFFIXES:
        await Store(hass, 1, f"{DOMAIN}_{entry.entry_id}{suffix}").async_remove()
