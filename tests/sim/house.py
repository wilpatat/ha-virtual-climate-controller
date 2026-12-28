"""A simulated house: real 0.9.x backups, each heater in its own simulated room.

Each heater starts from its own real backup (sanitized,
tests/data/backups_09x_two_houses_20261222.json): its settings and what it learned.
Every heater gets its own fake Eurom (whole-degree reading, its firmware quirks) and its
own simulated room (tests/sim/room.py), and all heaters of one house run in one Home
Assistant, as they do in that house. House A has one room, house B three; both houses use
electric heaters only.

The simulated room is not the real room: use it for behaviour (reaches the target, does
not flap, stays under the power limit), not for exact degrees.
"""
import json
from datetime import timedelta
from pathlib import Path

from homeassistant.components.climate import HVACMode
from homeassistant.helpers import area_registry as ar
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed, setup_test_component_platform

from custom_components.virtual_climate_controller.const import CONF_HEATER_ENTITY, DOMAIN

from ..conftest import FakeEurom
from .room import FRACTION, Room

BACKUPS = json.loads((Path(__file__).parent.parent / "data" / "backups_09x_two_houses_20261222.json").read_text())["backups"]
HOUSES = {
    "house_a": [b for b in BACKUPS if b["label"].startswith("house_a")],
    "house_b": [b for b in BACKUPS if b["label"].startswith("house_b")],
}
STEP = 10  # seconds
OUTDOOR = "sensor.sim_outdoor"
_TEMP = {"device_class": "temperature", "unit_of_measurement": "°C"}


class SimEurom(FakeEurom):
    """A FakeEurom with its own entity id; its reading is set by the simulation."""

    def __init__(self, name: str) -> None:
        super().__init__()
        self._attr_name = name
        self._attr_unique_id = name

    def set_reading(self, value: int) -> None:
        self._attr_current_temperature = value
        self.async_write_ha_state()


def stage_of(eurom) -> str:
    if eurom.hvac_mode == HVACMode.OFF:
        return "off"
    return eurom.fan_mode if eurom.fan_mode in FRACTION else "off"


async def _call(client, payload, msg_id):
    await client.send_json({"id": msg_id, **payload})
    msg = await client.receive_json()
    while msg.get("id") != msg_id:
        msg = await client.receive_json()
    return msg


async def build_house(hass, hass_ws_client, items, *, start, outdoor, power_high=None, priorities=None):
    """One controller per backup, each in its own area with its own room sensor."""
    hass.states.async_set(OUTDOOR, str(outdoor), _TEMP)
    names = [f"sim_heater_{i}" for i in range(len(items))]
    euroms = [SimEurom(name) for name in names]
    setup_test_component_platform(hass, "climate", euroms)
    assert await async_setup_component(hass, "climate", {"climate": {"platform": "test"}})
    await hass.async_block_till_done()
    client = await hass_ws_client(hass)
    msg_id = 1
    sims = []
    for i, (item, eurom, name) in enumerate(zip(items, euroms, names, strict=False)):
        room = Room(room=start, outdoor=outdoor)
        sensor = f"sensor.sim_room_{i}"
        hass.states.async_set(sensor, f"{room.room:.2f}", _TEMP)
        eurom.set_reading(room.reading)
        entry = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: f"climate.{name}"}, title=f"Virtual {name}")
        entry.add_to_hass(hass)
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        area = ar.async_get(hass).async_get_or_create(f"Sim room {i}")
        msg_id += 1
        assert (await _call(client, {"type": f"{DOMAIN}/panel/set_area", "entry_id": entry.entry_id,
                                     "area_id": area.id}, msg_id))["success"]
        backup = json.loads(json.dumps(item["backup"]))
        backup["heater_entity"] = f"climate.{name}"
        backup["house"] = None
        backup["options"] = {"room_sensors": [{"entity_id": sensor}], "outdoor_sensor": OUTDOOR, "outdoor_weather": None}
        if power_high is not None:
            backup["settings"]["power_high_watts"] = power_high
        if priorities is not None:
            backup["settings"]["house_priority"] = priorities[i]
        msg_id += 1
        msg = await _call(client, {"type": f"{DOMAIN}/panel/import_settings", "entry_id": entry.entry_id,
                                   "backup": backup}, msg_id)
        assert msg["success"], msg
        await hass.async_block_till_done()
        sims.append({"entry_id": entry.entry_id, "eurom": eurom, "room": room, "sensor": sensor, "label": item["label"]})
    return sims


def controller_of(hass, sim):
    return hass.data[DOMAIN][sim["entry_id"]]


async def run(hass, freezer, sims, seconds, trace):
    """Advance the house in steps of STEP seconds; trace gets (stage, room) per heater per step."""
    for _ in range(0, int(seconds), STEP):
        row = []
        for sim in sims:
            stage = stage_of(sim["eurom"])
            sim["room"].step(STEP, stage)
            if sim["room"].reading != sim["eurom"].current_temperature:
                sim["eurom"].set_reading(sim["room"].reading)
            hass.states.async_set(sim["sensor"], f"{sim['room'].room:.2f}", _TEMP)
            row.append((stage, sim["room"].room))
        freezer.tick(timedelta(seconds=STEP))
        async_fire_time_changed(hass, dt_util.utcnow())
        await hass.async_block_till_done(wait_background_tasks=True)
        await hass.async_block_till_done(wait_background_tasks=True)
        trace.append(row)
