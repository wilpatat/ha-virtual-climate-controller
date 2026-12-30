import asyncio

from homeassistant.loader import async_get_integration

from homeassistant.helpers import config_validation as cv
from homeassistant.core import callback
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er

from .const import CONF_ROOM_SENSORS, DOMAIN
from .controller import Controller
from .house import adopt_device_outdoor, async_get_house
from . import room_service, room_settings as rs
from .sensor import HOT_WATER_HOST
from .consumption import CONSUMPTION
from .panel_data import notify_rooms, room_area
from .room import Room
from .sensor_check import clear_issues
from . import dashboard
from .panel import async_remove_panel_if_unused, async_setup_panel, async_start_heater, async_unload_heater

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

PLATFORMS = ["button", "climate", "number", "sensor", "select", "switch"]

# Entities that no longer exist. Power Control Enabled became the
# Operating mode select in 0.7.0. Keep learning is a room setting since 0.10
# (room_settings.py; the panel and the set_room_setting action change it).
REMOVED_ENTITIES = (("switch", "power_control_enabled"), ("switch", "keep_learning"))


async def async_setup(hass, config):
    """Actions that work for all heaters at once."""
    # The version that is running: the panel compares it with its own and asks for a
    # restart when they differ (files updated by HACS, Home Assistant not restarted yet).
    hass.data[f"{DOMAIN}_version"] = str((await async_get_integration(hass, DOMAIN)).version)
    dashboard.async_register(hass)
    room_service.async_register(hass)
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

        # A renamed area changes the room's name on the panel (panel_data.rooms_overview) and is
        # not a device-registry change, so it gets its own notice to the rooms subscribers.
        @callback
        def _on_area_registry_updated(event):
            notify_rooms(hass)
        hass.bus.async_listen(ar.EVENT_AREA_REGISTRY_UPDATED, _on_area_registry_updated)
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
    or another entry's reload - only a room with no members left is dropped.

    One at a time: devices start side by side after a restart and each start (and every
    device-registry change) runs this. Two runs interleaving at an await saw each other's
    half-done rooms - found in the live check (2026-12-23), where a device's own stored
    strategy was lost that way."""
    lock = hass.data.setdefault(f"{DOMAIN}_rooms_lock", asyncio.Lock())
    async with lock:
        await _sync_rooms_locked(hass)
    notify_rooms(hass)


async def _sync_rooms_locked(hass):
    existing = hass.data.get(f"{DOMAIN}_rooms", {})
    # Only devices that finished starting: one that is still loading (devices start side by
    # side after a restart) joins on its own _sync_rooms call, right after its start().
    controllers = [c for c in hass.data.get(DOMAIN, {}).values()
                   if hasattr(c, "source") and getattr(c, "started", False)]
    # What each device's room settings were (room_settings.py), so a device whose room
    # changed acts on what is different now. A device in a room takes the room's values
    # along in memory: if it leaves the room it is a room of one with those values.
    before = {}
    for controller in controllers:
        before[controller] = (controller.room, rs.clone(controller.room_settings))
        if controller.room is not None and not controller._room_settings_pending:
            # (Not over values of its own the room has not taken over yet.)
            controller._own_room = rs.clone(controller.room.settings)
    for room in existing.values():
        room.members = []  # recomputed below; the Room object (and its loaded learner) is kept
    rooms = {}
    for controller in controllers:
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
        # The room keeps its own settings (room_settings.py, bouwplan V24): a device that
        # joins takes the room's, with a notice where it differed, and stores no copy.
        await room.adopt_settings(hass)
    for controller in controllers:
        old_room, old_settings = before[controller]
        if controller.room is None and old_room is not None:
            # Out of its room: a room of one now, keeping the room's values itself.
            controller._room_settings_pending = True
            await controller.save()
        for key in rs.ROOM_KEYS:
            if old_settings.get(key) != controller.room_settings.get(key):
                await controller.room_setting_changed(key, old_settings.get(key))


async def _options_updated(hass, entry):
    """Room sensors in the options (an older options flow, or something written by hand):
    they are a room setting (room_settings.py), so they go to the room and leave the options.
    An old per-device outdoor source in the options still reloads the entry, so its setup
    moves it to the house (house.adopt_device_outdoor) - and the room sensors with it."""
    from .const import CONF_OUTDOOR_SENSOR, CONF_OUTDOOR_WEATHER

    if CONF_OUTDOOR_WEATHER in entry.options or CONF_OUTDOOR_SENSOR in entry.options:
        await hass.config_entries.async_reload(entry.entry_id)
        return
    if CONF_ROOM_SENSORS not in entry.options:
        return
    sensors = entry.options[CONF_ROOM_SENSORS]
    hass.config_entries.async_update_entry(
        entry, options={k: v for k, v in entry.options.items() if k != CONF_ROOM_SENSORS})
    ctrl = hass.data.get(DOMAIN, {}).get(entry.entry_id)
    if ctrl is not None:
        try:
            await ctrl.set_room_setting(CONF_ROOM_SENSORS, sensors)
        except ValueError:
            pass  # not a list of sensors: nothing to keep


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
        meter = hass.data.get(CONSUMPTION)
        if hass.data.get(HOT_WATER_HOST) == entry.entry_id:
            hass.data.pop(HOT_WATER_HOST)
            if meter is not None:
                meter.drop_host()
        if meter is not None:
            if hass.data[DOMAIN]:
                meter.tick()
            else:
                await meter.stop()
                hass.data.pop(CONSUMPTION)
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

    async_remove_panel_if_unused(hass, leaving=entry.entry_id)
    clear_issues(hass, entry)
    for suffix in ENTRY_STORE_SUFFIXES:
        await Store(hass, 1, f"{DOMAIN}_{entry.entry_id}{suffix}").async_remove()
