"""Phase 5's CV-overzicht: per-room current/expected demand and share of the
total, over the panel/rooms websocket command. See panel_data.rooms_overview.
"""
from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

from custom_components.virtual_climate_controller.const import (
    BACKEND_CV_ZONE,
    CONF_BACKEND_TYPE,
    CONF_HEATER_ENTITY,
    CONF_ZONE_ENTITIES,
    DOMAIN,
)
from custom_components.virtual_climate_controller.panel_data import rooms_overview

from .conftest import CV_ZONE_PHYSICALS


async def test_rooms_overview_lists_a_standalone_heater(hass: HomeAssistant, controller, hass_ws_client):
    """No Area configured: the heater is its own, standalone room (fase 5
    includes every heater, not only ones grouped by Area)."""
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/rooms"})
    msg = await client.receive_json()
    assert msg["success"]
    rooms = msg["result"]["rooms"]
    assert len(rooms) == 1
    assert rooms[0]["name"] == "Virtual Eurom"
    assert rooms[0]["demand_percent"] is None  # no decision yet, see test_panel.py
    assert rooms[0]["share_percent"] == 0.0


async def test_rooms_overview_shares_add_up(hass: HomeAssistant, controller, hass_ws_client):
    controller.decision = {"requested": 25}
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/rooms"})
    msg = await client.receive_json()
    room = msg["result"]["rooms"][0]
    assert room["demand_percent"] == 25
    assert room["share_percent"] == 0.0  # an electric heater takes nothing from the boiler


async def test_rooms_overview_expected_demand_from_the_forecast(hass: HomeAssistant, controller, hass_ws_client):
    """A room at 0 % now but with a forecast building up shows that too,
    instead of reading as "nothing going on" (the plan's explicit requirement)."""
    controller.decision = {"requested": 0, "expected_demand": 42}
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/rooms"})
    msg = await client.receive_json()
    room = msg["result"]["rooms"][0]
    assert room["demand_percent"] == 0
    assert room["expected_demand_percent"] == 42


async def test_rooms_overview_includes_current_and_target_temperature(hass: HomeAssistant, controller, hass_ws_client):
    """The room's current/target, straight from the already-computed values the
    card/climate entity use (Controller.room_temperature/.target) - no new
    measurement, needed for the dev UI's per-room temperature display."""
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/rooms"})
    msg = await client.receive_json()
    room = msg["result"]["rooms"][0]
    assert room["current_temperature"] == controller.room_temperature
    assert room["target_temperature"] == controller.target


async def test_rooms_overview_includes_backend_kind(hass: HomeAssistant, controller, hass_ws_client):
    """So the dev UI can single out the CV-ketel/regelaar card (backend_kind
    "setpoint") without guessing from the entity's name."""
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/rooms"})
    msg = await client.receive_json()
    room = msg["result"]["rooms"][0]
    assert room["backend_kind"] == controller.backend_kind


async def test_rooms_overview_includes_devices(hass: HomeAssistant, controller, hass_ws_client):
    """Fase 4's per-apparaat kaart needs a devices list per room, one entry per
    controller in that room - the single stage controller fixture reports itself
    as a stage device with its real room_priority/power_low/power_medium."""
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/rooms"})
    msg = await client.receive_json()
    room = msg["result"]["rooms"][0]
    devices = room["devices"]
    assert len(devices) == 1
    device = devices[0]
    assert device["name"] == controller.name
    assert device["entry_id"] == controller.entry.entry_id
    assert device["backend_kind"] == "stage"
    assert device["actual_power"] == controller.actual_power
    assert device["room_priority"] == controller.values.get("room_priority")
    assert device["power_low"] == controller.values.get("power_low")
    assert device["power_medium"] == controller.values.get("power_medium")
    assert device["anticipation_max"] is None  # stage backend: boost ceiling is setpoint/cv_zone-only
    assert device["source"] == controller.source
    assert device["climate_entity_id"] is not None
    assert hass.states.get(device["climate_entity_id"]) is not None


async def test_rooms_overview_includes_climate_entity_id(hass: HomeAssistant, controller, hass_ws_client):
    """The room-wide thermostat stepper (dev-paneel, Stap A) needs a climate entity
    it can call set_temperature on - any member's virtual climate entity works,
    since Room.broadcast_target syncs the target across the room from there."""
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/rooms"})
    msg = await client.receive_json()
    room = msg["result"]["rooms"][0]
    assert room["climate_entity_id"] is not None
    assert hass.states.get(room["climate_entity_id"]) is not None


async def test_rooms_overview_includes_house_priority(hass: HomeAssistant, controller, hass_ws_client):
    """Stap F (huisniveau, CV-overzicht): house_priority is editable per room, mirroring
    Room.house_priority's own rule that the first member's value speaks for the room."""
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/rooms"})
    msg = await client.receive_json()
    room = msg["result"]["rooms"][0]
    assert room["house_priority"] == controller.values.get("house_priority", 0)
    assert room["house_priority_entry_id"] == controller.entry.entry_id


async def test_rooms_overview_cv_zone_gets_one_device_per_valve(hass: HomeAssistant, cv_zone_valves, hass_ws_client):
    """A room with a cv_zone controller covering two physical valves (e.g. the
    Woonkamer's two thermostat valves in one zone) must list two devices, one
    per valve - not one combined/collapsed entry. Regression for the bug where
    the dev UI only ever showed the zone's first valve."""
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={
            CONF_HEATER_ENTITY: CV_ZONE_PHYSICALS[0],
            CONF_ZONE_ENTITIES: CV_ZONE_PHYSICALS,
            CONF_BACKEND_TYPE: BACKEND_CV_ZONE,
        },
        title="Virtual CV zone",
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()

    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/rooms"})
    msg = await client.receive_json()
    room = msg["result"]["rooms"][0]
    devices = room["devices"]
    assert len(devices) == 2
    assert devices[0]["key"] != devices[1]["key"]  # each valve is its own, addressable card
    for device in devices:
        assert device["backend_kind"] == "cv_zone"
        assert device["zone_count"] == 2


class _FakeEntry:
    def __init__(self, entry_id):
        self.entry_id = entry_id


class _FakeController:
    """Just enough for rooms_overview: no registered entity, so room_area(hass, ...)
    finds none and this controller counts as its own, standalone room."""

    def __init__(self, entry_id, name, demand_percent, source="climate.does_not_exist"):
        self.source = source
        self.entry = _FakeEntry(entry_id)
        self.name = name
        self.demand_percent = demand_percent
        self.expected_demand_percent = None


async def test_rooms_overview_splits_share_across_rooms(hass: HomeAssistant):
    hass.data[DOMAIN] = {
        "a": _FakeController("a", "Woonkamer", 30),
        "b": _FakeController("b", "Bijkeuken", 10),
        "c": _FakeController("c", "Hal", 100),  # electric: no part of the boiler demand
    }
    for key in ("a", "b"):
        hass.data[DOMAIN][key].backend_kind = "setpoint"
        hass.data[DOMAIN][key].available = False
    rooms = {r["name"]: r for r in rooms_overview(hass)}
    assert rooms["Woonkamer"]["share_percent"] == 75.0
    assert rooms["Bijkeuken"]["share_percent"] == 25.0
    assert rooms["Hal"]["share_percent"] == 0.0


async def test_rooms_overview_temperature_missing_without_crashing(hass: HomeAssistant):
    """A minimal controller with no room_temperature/target attribute at all
    (like _FakeController) must not crash rooms_overview - it just reports
    None, same as a missing demand_percent."""
    hass.data[DOMAIN] = {"a": _FakeController("a", "Woonkamer", 30)}
    room = rooms_overview(hass)[0]
    assert room["current_temperature"] is None
    assert room["target_temperature"] is None
    assert room["backend_kind"] is None


async def test_rooms_overview_devices_without_crashing_on_a_minimal_controller(hass: HomeAssistant):
    """_FakeController has no .values, .backend_kind, .output_percent or .actual_power
    at all - the devices list must still report one entry, falling back to "stage"
    and None fields, same defensive style as the room-level fields above."""
    hass.data[DOMAIN] = {"a": _FakeController("a", "Woonkamer", 30)}
    room = rooms_overview(hass)[0]
    assert len(room["devices"]) == 1
    device = room["devices"][0]
    assert device["backend_kind"] == "stage"
    assert device["output_percent"] is None
    assert device["room_priority"] is None
