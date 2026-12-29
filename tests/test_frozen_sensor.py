"""A room sensor that stands still while the heater works (the owner's export, 28 Dec): after
a restart it handed VCC's own estimate back, and the heater stayed on High for five hours."""
import json
from datetime import datetime, timedelta
from pathlib import Path

from homeassistant.core import callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_state_change_event
from pytest_homeassistant.common import async_fire_time_changed

from custom_components.virtual_climate_controller.const import DOMAIN
from custom_components.virtual_climate_controller.core.measure import FrozenSensorWatch, StuckMembers

from tests.conftest import ROOM_SENSOR

VIRTUAL = "climate.virtual_eurom"
UNIT = {"device_class": "temperature", "unit_of_measurement": "°C"}


def _run(watch, hours, *, heating=True, room=15.0, start=15.0, rise=7.0, target=19.0):
    ticks = int(hours * 60)
    for i in range(ticks):
        watch.advance(60, heating, room, start + rise * min(1.0, i / 60), target)
    return watch.frozen


def test_two_hours_of_heating_without_any_change_is_frozen():
    assert _run(FrozenSensorWatch(), 1.9) is False
    assert _run(FrozenSensorWatch(), 2.1) is True


def test_a_sensor_that_moves_even_a_tenth_is_trusted():
    watch = FrozenSensorWatch()
    for hour in range(6):
        _run(watch, 1.0, room=15.0 + hour / 10)
    assert watch.frozen is False


def test_no_verdict_without_heating_or_near_the_target_or_without_a_warmer_heater():
    assert _run(FrozenSensorWatch(), 6, heating=False) is False
    assert _run(FrozenSensorWatch(), 6, room=18.5) is False  # held at the target by a coarse sensor
    assert _run(FrozenSensorWatch(), 4, rise=1.0) is False  # five hours would be enough


def test_it_is_trusted_again_once_it_moves():
    watch = FrozenSensorWatch()
    assert _run(watch, 3) is True
    watch.advance(60, True, 15.2, 22, 19)
    assert watch.frozen is False


async def _echo_after_a_dropout(hass, eurom, controller, freezer, hours):
    """The real sensor drops out and something then passes VCC's own room temperature on."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=19)
    await hass.async_block_till_done()
    hass.states.async_set(ROOM_SENSOR, "unavailable", UNIT)
    await hass.async_block_till_done()

    @callback
    def echo(_event=None):
        value = hass.states.get(VIRTUAL).attributes.get("current_temperature")
        if value is not None:
            hass.states.async_set(ROOM_SENSOR, str(value), UNIT)

    echo()
    unsub = async_track_state_change_event(hass, [VIRTUAL], echo)
    for minute in range(1, int(hours * 60) + 1):
        freezer.tick(timedelta(seconds=60))
        if minute % 30 == 0:
            eurom.set_room(min(22, 15 + minute // 30), sensor=False)
        async_fire_time_changed(hass)
        await hass.async_block_till_done()
    return unsub


async def test_an_echoed_sensor_is_left_out_and_the_heater_stops(hass, eurom, controller, freezer):
    unsub = await _echo_after_a_dropout(hass, eurom, controller, freezer, 5)
    m = controller.measurement
    assert [w["code"] for w in m.warnings] == ["room_sensor_frozen"]
    assert m.room_source == "heater_minus_lead"
    assert m.room_temperature > 19
    assert eurom._attr_fan_mode == "off"
    # What the frozen value taught about reads too warm is taken back.
    assert (m.lead_learner.value("high") or 0) < 1
    unsub()


async def test_vccs_own_room_sensor_as_room_sensor_is_left_out_too(hass, eurom, controller, freezer):
    """Choosing VCC's own sensor stays possible; it simply cannot keep the heater going."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=19)
    await hass.async_block_till_done()
    own = er.async_get(hass).async_get_entity_id(
        "sensor", "virtual_climate_controller", f"virtual_climate_controller_{controller.source}_diag_room")
    await controller.set_room_setting("room_sensors", [{"entity_id": own, "include": True, "weight": 1.0,
                                                        "correction": 0.0}])
    await hass.async_block_till_done()
    for minute in range(1, 301):
        freezer.tick(timedelta(seconds=60))
        if minute % 30 == 0:
            eurom.set_room(min(22, 15 + minute // 30), sensor=False)
        async_fire_time_changed(hass)
        await hass.async_block_till_done()
    assert eurom._attr_fan_mode == "off"
    assert controller.measurement.room_temperature > 19


async def test_the_sensor_counts_again_when_it_moves(hass, eurom, controller, freezer):
    unsub = await _echo_after_a_dropout(hass, eurom, controller, freezer, 3)
    unsub()
    hass.states.async_set(ROOM_SENSOR, "17.3", UNIT)
    freezer.tick(timedelta(seconds=60))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert controller.measurement.room_source == "sensor_group"
    assert controller.measurement.warnings == []


def test_the_measured_evening_is_found_after_two_hours():
    data = json.loads((Path(__file__).parent / "data" / "frozen_room_sensor_20261228.json").read_text(encoding="utf-8"))
    rows = data["samples"]
    times = [datetime.fromisoformat(r["time"]) for r in rows]
    watch, found = FrozenSensorWatch(), None
    for row, start, end in zip(rows, times, times[1:]):
        at = start
        while at < end and found is None:
            step = min(60.0, (end - at).total_seconds())
            at += timedelta(seconds=step)
            if watch.advance(step, row["stage"] != "off", row["room_temperature"], row["eurom_reading"], row["target"]):
                found = at
    assert found is not None
    assert (found - times[0]).total_seconds() < 2.6 * 3600


def test_a_warm_heater_is_caught_after_hours_without_a_change():
    """After a restart during heating the heater's reading has nothing left to rise."""
    watch = FrozenSensorWatch()
    found = [watch.advance(60, True, 15.0, 22.0, 19.0) for _ in range(6 * 60)]
    assert found.index(True) == 5 * 60 - 1  # the 300th minute


def test_an_hour_and_a_half_on_high_without_any_change_is_enough():
    """29 Dec: a copied value held 15.5 C while the heater read 17 C on High; no 3 C rise ever came."""
    def run(minutes, *, reading=17.0, room=15.5, strong=True):
        watch = FrozenSensorWatch()
        for _ in range(minutes):
            watch.advance(60, True, room, reading, 19.0, strong=strong)
        return watch.frozen

    assert run(89) is False
    assert run(91) is True
    assert run(240, strong=False) is False  # on Low the older limits count
    assert run(240, reading=16.0) is False  # the heater itself does not read clearly warmer
    assert run(240, room=18.5, reading=21.0) is False  # close to the target
    moving = FrozenSensorWatch()
    for minute in range(240):
        moving.advance(60, True, 15.0 + (minute // 45) / 10, 19.0, 19.0, strong=True)
    assert moving.frozen is False


def test_a_short_stop_does_not_start_the_count_again():
    watch = FrozenSensorWatch()
    found = False
    for minute in range(200):
        heating = minute % 40 >= 5  # five minutes off every 40
        found = watch.advance(60, heating, 15.0, 15.0 + minute / 30, 19.0) or found
    assert found


def _members(members, minutes, values, heating=True, target=19.0):
    for minute in range(minutes):
        members.advance(60, values(minute), heating, target)


def test_one_dead_sensor_in_a_group_is_left_out():
    members = StuckMembers()
    _members(members, 200, lambda m: {"sensor.dead": 15.0, "sensor.good": round(min(23.0, 15 + m / 20), 1)})
    assert members.stuck == {"sensor.dead"}
    members.advance(60, {"sensor.dead": 15.2, "sensor.good": 23.0}, True, 19.0)  # it moves again
    assert members.stuck == set()


def test_two_steady_sensors_are_both_kept():
    members = StuckMembers()
    _members(members, 400, lambda m: {"sensor.a": 19.0, "sensor.b": 19.5 + (m % 7) / 10})
    assert members.stuck == set()


def test_an_open_window_does_not_cost_the_good_sensor():
    """Review 28 Dec: the sensor by the window dropped and the steady good one was left out."""
    members = StuckMembers()
    _members(members, 200, lambda m: {"sensor.a": 19.0, "sensor.window": 19.0}, target=20.0)
    _members(members, 60, lambda m: {"sensor.a": 19.0, "sensor.window": 11.0 + m / 100}, target=20.0)
    assert members.stuck == set()
    _members(members, 200, lambda m: {"sensor.a": 19.0, "sensor.window": round(min(19.2, 12 + m / 10), 1)}, target=20.0)
    assert members.stuck == set()


def test_a_sensor_dropping_out_or_coming_back_costs_nothing():
    members = StuckMembers()
    _members(members, 200, lambda m: {"a": 17.0, "b": 17.1, "c": 13.0})
    _members(members, 60, lambda m: {"a": 17.0, "b": 17.1, "c": None})
    _members(members, 60, lambda m: {"a": 17.0, "b": 17.1, "c": 27.0})
    assert members.stuck == set()


def test_closing_a_window_again_does_not_cost_the_good_sensor():
    members = StuckMembers()
    _members(members, 30, lambda m: {"sensor.a": 19.0, "sensor.window": 21.0}, target=20.5)
    _members(members, 30, lambda m: {"sensor.a": 19.0, "sensor.window": 14.0}, target=20.5)
    _members(members, 300, lambda m: {"sensor.a": 19.0, "sensor.window": round(min(21.0, 14 + m / 10), 1)}, target=20.5)
    assert members.stuck == set()


async def test_a_left_out_sensor_stays_out_after_a_restart(hass, eurom, controller, freezer):
    unsub = await _echo_after_a_dropout(hass, eurom, controller, freezer, 5)
    unsub()
    assert controller.measurement.frozen.frozen
    entry_id = controller.entry.entry_id
    assert await hass.config_entries.async_reload(entry_id)
    await hass.async_block_till_done()
    fresh = hass.data[DOMAIN][entry_id]
    for _ in range(3):
        freezer.tick(timedelta(seconds=60))
        async_fire_time_changed(hass)
        await hass.async_block_till_done()
    assert fresh is not controller
    assert [w["code"] for w in fresh.measurement.warnings] == ["room_sensor_frozen"]
    assert fresh.measurement.room_source == "heater_minus_lead"
    # A value of its own brings the sensor back, also after that restart.
    hass.states.async_set(ROOM_SENSOR, "12.3", UNIT)
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=60))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert not fresh.measurement.frozen.frozen
    assert fresh.measurement.guard_state() is None


async def test_a_stopped_stuck_heater_stays_stopped_after_a_restart(hass, eurom, controller, freezer):
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=19)
    hass.states.async_set(ROOM_SENSOR, "unavailable", UNIT)
    for minute in range(1, 4 * 60):
        freezer.tick(timedelta(seconds=60))
        if minute % 20 == 0:
            eurom.async_write_ha_state()
        async_fire_time_changed(hass)
        await hass.async_block_till_done()
    assert controller.measurement.heater_stuck.stuck
    entry_id = controller.entry.entry_id
    assert await hass.config_entries.async_reload(entry_id)
    await hass.async_block_till_done()
    fresh = hass.data[DOMAIN][entry_id]
    for _ in range(3):
        freezer.tick(timedelta(seconds=60))
        async_fire_time_changed(hass)
        await hass.async_block_till_done()
    assert fresh.measurement.heater_stuck.stuck
    assert eurom._attr_fan_mode == "off"


def test_the_guards_survive_being_written_down():
    watch = FrozenSensorWatch()
    assert watch.state() is None
    _run(watch, 3)
    again = FrozenSensorWatch()
    again.restore(json.loads(json.dumps(watch.state())))
    assert again.frozen and again.ignores(15.0, None)
    members = StuckMembers()
    members.restore({"sensor.a": 15.0})
    members.advance(60, {"sensor.a": 15.0, "sensor.b": 17.0}, True, 19.0)
    assert members.stuck == {"sensor.a"} and members.state() == {"sensor.a": 15.0}
    members.advance(60, {"sensor.a": 15.2, "sensor.b": 17.0}, True, 19.0)
    assert members.stuck == set()

