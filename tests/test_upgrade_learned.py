"""Upgrading from 0.9.x keeps what a heater already learned.

In 0.9.x every heater had its own learned loss numbers
(`virtual_climate_controller_<entry_id>_learned`). Since 0.10.0 a room learns
(room.py, one shared Learner per Home Assistant Area, in its own store). The
room's store does not exist yet right after the update, so without
Room.seed_from_members the room started empty and learning control lost its
advice. These tests start from a 0.9.1-shaped store, the way a HACS update
leaves it.
"""
import json
from pathlib import Path

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar
from pytest_homeassistant.common import MockConfigEntry

from custom_components.virtual_climate_controller.const import CONF_HEATER_ENTITY, DOMAIN

from .conftest import PHYSICAL, FakeEurom

# Shape of a 0.9.1 learned store (as written by learning.py's save_learning).
LEARNED_091 = {
    "sums": {"0": [8.59, 24.22], "2": [20.77, 61.79]},
    "samples": 78,
    "since": {"0": 9511.5, "2": 91723.5},
    "heater_lead": {"lead": -0.39, "stage": "medium", "at": "2026-12-12T10:44:05+00:00"},
    "lead_learned": {"medium": [0.148, 1.8]},
}


async def _call(client, payload, msg_id=1):
    await client.send_json({"id": msg_id, **payload})
    msg = await client.receive_json()
    while msg.get("id") != msg_id:
        msg = await client.receive_json()
    return msg


async def _setup_091_heater(hass: HomeAssistant, hass_storage):
    entry = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: PHYSICAL},
                            title="Virtual Eurom", entry_id="from091")
    entry.add_to_hass(hass)
    key = f"virtual_climate_controller_{entry.entry_id}_learned"
    hass_storage[key] = {"version": 1, "key": key, "data": dict(LEARNED_091)}
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry, hass.data[DOMAIN][entry.entry_id]


async def _put_in_area(hass: HomeAssistant, hass_ws_client, entry, name="Bijkeuken"):
    area = ar.async_get(hass).async_get_or_create(name)
    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": f"{DOMAIN}/panel/set_area", "entry_id": entry.entry_id, "area_id": area.id})
    assert msg["success"]
    await hass.async_block_till_done()


async def test_room_takes_over_the_heaters_learned_data(hass: HomeAssistant, eurom: FakeEurom,
                                                       hass_storage, hass_ws_client):
    entry, ctrl = await _setup_091_heater(hass, hass_storage)
    assert ctrl.learner.samples == 78  # standalone: its own learner, as in 0.9.1

    await _put_in_area(hass, hass_ws_client, entry)

    assert ctrl.room is not None
    assert ctrl.learner is ctrl.room.learner
    assert ctrl.learner.samples == 78
    assert ctrl.learner.sums["2"] == [20.77, 61.79]
    # A copy: the device's own backup stays its own object.
    assert ctrl.learner is not ctrl._own_learner
    # Saved right away, so a restart straight after the update keeps it.
    stored = await ctrl.room._store.async_load()
    assert stored["samples"] == 78
    # The heater's own calibration (lead) is per device and is untouched.
    assert ctrl.measurement.lead_learner.learned["medium"] == [0.148, 1.8]


async def test_survives_a_reload_after_the_update(hass: HomeAssistant, eurom: FakeEurom,
                                                 hass_storage, hass_ws_client):
    entry, _ctrl = await _setup_091_heater(hass, hass_storage)
    await _put_in_area(hass, hass_ws_client, entry)

    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()

    ctrl = hass.data[DOMAIN][entry.entry_id]
    assert ctrl.room is not None
    assert ctrl.learner.samples == 78


async def test_a_reset_in_the_room_is_not_undone(hass: HomeAssistant, eurom: FakeEurom,
                                                hass_storage, hass_ws_client):
    """Reset learned values empties the room's learner and saves that; the device's
    own copy still has the old numbers, but they must not come back."""
    entry, ctrl = await _setup_091_heater(hass, hass_storage)
    await _put_in_area(hass, hass_ws_client, entry)

    await ctrl.reset_learning()
    assert ctrl.learner.samples == 0

    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()

    ctrl = hass.data[DOMAIN][entry.entry_id]
    assert ctrl.learner.samples == 0


REAL_BACKUPS = [
    item
    for name in ("backups_09x_two_houses_20261222.json", "backups_09x_third_house_20261228.json")
    for item in json.loads((Path(__file__).parent / "data" / name).read_text())["backups"]
]


@pytest.mark.parametrize("item", REAL_BACKUPS, ids=[b["label"] for b in REAL_BACKUPS])
async def test_a_real_09x_backup_restores_into_a_room(hass: HomeAssistant, eurom: FakeEurom,
                                                      hass_storage, hass_ws_client, item):
    """Real backups made on the 0.9.x release (sanitized, tests/data): they pass validation
    with the current code, the settings come back, and the learned data becomes the room's."""
    backup = item["backup"]
    entry = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: PHYSICAL}, title="Virtual Eurom")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    await _put_in_area(hass, hass_ws_client, entry)

    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": f"{DOMAIN}/panel/import_settings", "entry_id": entry.entry_id,
                               "backup": backup}, 5)
    assert msg["success"], msg
    await hass.async_block_till_done()

    ctrl = hass.data[DOMAIN][entry.entry_id]
    learned = backup["learned"]
    assert ctrl.room is not None
    assert ctrl.learner is ctrl.room.learner
    assert ctrl.learner.samples == learned["samples"]
    # Bands with real values come back as they were; a band with nothing but q = 0 may be
    # cleared once on load (learned on a frost target with the heater off).
    real = {k: list(v) for k, v in learned["sums"].items() if v[1] != 0}
    assert {k: v for k, v in ctrl.learner.sums.items() if v[1] != 0} == real
    assert set(ctrl.learner.sums) <= set(learned["sums"])
    assert ctrl.target == backup["settings"]["target"]
    # A room setting since 0.10 (room_settings.py): the restore made it the room's.
    assert ctrl.room_settings["intervention"] == backup["settings"]["intervention"]
    assert ctrl.room.settings["intervention"] == backup["settings"]["intervention"]
    # Settings that did not exist in 0.9.x get their defaults.
    assert "room_priority" in ctrl.values and "house_priority" in ctrl.room_settings
    stored = await ctrl.room._store.async_load()
    assert stored["samples"] == learned["samples"]


async def test_restoring_an_older_backup_keeps_newer_settings(hass: HomeAssistant, eurom: FakeEurom,
                                                             hass_storage, hass_ws_client):
    """A 0.9.x backup has no power on High: the one set now stays, so the heater keeps
    counting for the power limit."""
    entry = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: PHYSICAL}, title="Virtual Eurom")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": f"{DOMAIN}/panel/set_value", "entry_id": entry.entry_id,
                               "key": "power_high_watts", "value": 2000})
    assert msg["success"], msg
    backup = REAL_BACKUPS[-1]["backup"]
    assert "power_high_watts" not in backup["settings"]
    msg = await _call(client, {"type": f"{DOMAIN}/panel/import_settings", "entry_id": entry.entry_id,
                               "backup": backup}, 2)
    assert msg["success"], msg
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][entry.entry_id]
    assert ctrl.values["power_high_watts"] == 2000
    assert ctrl.target == backup["settings"]["target"]
