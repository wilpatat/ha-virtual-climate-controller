"""De bedien-opties per apparaat op de vermogentest: een Eurom heeft de standen die zijn kachel aanbiedt;
een elektrisch apparaat heeft geen standen (alleen aan en uit)."""

import asyncio
from types import SimpleNamespace

import pytest

from pytest_homeassistant.common import MockConfigEntry

from homeassistant.exceptions import HomeAssistantError

from custom_components.virtual_climate_controller import panel_power_learn
from custom_components.virtual_climate_controller import power_learn as pl
from custom_components.virtual_climate_controller import power_learn as pl

from custom_components.virtual_climate_controller.const import BACKEND_ELECTRIC_SETPOINT, BACKEND_STAGE, DOMAIN
from custom_components.virtual_climate_controller.panel_power_learn import RECOVERY_KEY, _recover, _any_running, _may_cancel, _probe_setpoint, _record, _settings, _stands, _to_restore, NOT_ALL_BACK, _check_followed, _finish, _measure_manual, _session


def test_eurom_settings_include_low_and_medium_percent():
    ctrl = SimpleNamespace(values={"power_high_watts": 2000, "power_low": 40, "power_medium": 60})
    assert _settings(ctrl, BACKEND_STAGE) == {"power_high_watts": 2000.0, "power_low": 40.0, "power_medium": 60.0}


def test_electric_settings_have_only_high_watts():
    ctrl = SimpleNamespace(values={"power_high_watts": 1000})
    assert _settings(ctrl, BACKEND_ELECTRIC_SETPOINT) == {"power_high_watts": 1000.0}


def test_eurom_stands_follow_the_physical_fan_modes():
    physical = SimpleNamespace(attributes={"fan_modes": ["off", "low", "high", "auto"]})
    ctrl = SimpleNamespace(backend_kind=BACKEND_STAGE, physical=physical)
    assert _stands(ctrl) == ["low", "high"]


def test_eurom_without_physical_state_has_no_stands():
    ctrl = SimpleNamespace(backend_kind=BACKEND_STAGE, physical=None)
    assert _stands(ctrl) == []


def test_electric_heater_has_no_stands():
    ctrl = SimpleNamespace(backend_kind=BACKEND_ELECTRIC_SETPOINT, physical=None)
    assert _stands(ctrl) == []


def test_a_second_measurement_is_blocked_while_one_is_still_running():
    busy = SimpleNamespace(done=lambda: False)
    done = SimpleNamespace(done=lambda: True)
    assert _any_running({"a": {"task": done}, "b": {"task": busy}})
    assert not _any_running({"a": {"task": done}})
    assert not _any_running({})


def test_stop_never_cancels_the_restore_and_cancels_only_once():
    assert _may_cancel({})
    assert not _may_cancel({"step": "terugzetten"})
    assert not _may_cancel({"stopping": True})


def test_each_stand_is_kept_and_its_cycle_times_follow_the_whole_series():
    entry = {"stand": "low"}
    first = pl.Result(800, 1, None, "laag", "x", (800.0,), (5.0,), (True,), (9.0,))
    _record(entry, first, 0.0, [])
    entry["stand"] = "high"
    _record(entry, first, 25.0, [])
    assert set(entry["results"]) == {"low", "high"}
    assert entry["results"]["high"]["cycle_start"] == (30.0,)
    assert entry["results"]["high"]["cycle_end"] == (34.0,)
    assert entry["result"] == entry["results"]["high"]


def _thermostat(**attributes):
    return SimpleNamespace(attributes=attributes)


def test_a_device_with_its_own_thermostat_gets_a_target_above_the_room():
    assert _probe_setpoint(_thermostat(temperature=15, current_temperature=19.2, max_temp=25,
                                       target_temp_step=0.5)) == 22.5
    assert _probe_setpoint(_thermostat(temperature=20, current_temperature=23, max_temp=25)) == 25.0


def test_the_target_is_left_alone_when_the_device_already_heats_or_has_none():
    assert _probe_setpoint(_thermostat(temperature=30, current_temperature=19)) is None
    assert _probe_setpoint(_thermostat(current_temperature=19)) is None
    assert _probe_setpoint(None) is None


async def test_heaters_are_put_back_after_a_restart_during_a_measurement(hass, hass_storage):
    calls = []

    async def record(call):
        calls.append((call.service, dict(call.data)))

    for service in ("set_hvac_mode", "set_temperature"):
        hass.services.async_register("climate", service, record)

    def heater(source):
        ctrl = SimpleNamespace(backend_kind=BACKEND_ELECTRIC_SETPOINT, source=source, modes=[],
                               setpoint_backend=SimpleNamespace(remember_sent=lambda field, value: None))

        async def set_mode(mode):
            ctrl.modes.append(mode)

        ctrl.set_mode = set_mode
        hass.states.async_set(source, "heat", {"temperature": 22.0})
        return ctrl

    tested, other = heater("climate.tested"), heater("climate.other")
    hass.data[DOMAIN] = {"one": tested, "two": other}
    hass_storage[RECOVERY_KEY] = {"version": 1, "minor_version": 1, "key": RECOVERY_KEY, "data": {
        "one": {"prev_mode": "auto", "snapshot": {"two": "auto"}, "restore_step": 0, "prev_setpoint": 15.0}}}

    await _recover(hass)

    assert ("set_hvac_mode", {"entity_id": "climate.tested", "hvac_mode": "off"}) in calls
    assert ("set_temperature", {"entity_id": "climate.tested", "temperature": 15.0}) in calls
    assert tested.modes == ["auto"] and other.modes == ["auto"]
    assert hass_storage[RECOVERY_KEY]["data"] == {}


async def test_the_other_heaters_do_not_wait_for_an_unreachable_measured_one(hass, hass_storage, monkeypatch):
    from custom_components.virtual_climate_controller import panel_power_learn

    monkeypatch.setattr(panel_power_learn, "RECOVERY_WAIT_S", 0)
    tested = SimpleNamespace(backend_kind=BACKEND_ELECTRIC_SETPOINT, source="climate.tested")
    other = SimpleNamespace(backend_kind=BACKEND_ELECTRIC_SETPOINT, source="climate.other", modes=[])

    async def set_mode(mode):
        other.modes.append(mode)

    other.set_mode = set_mode
    hass.states.async_set("climate.tested", "unavailable")
    hass.data[DOMAIN] = {"one": tested, "two": other}
    hass_storage[RECOVERY_KEY] = {"version": 1, "minor_version": 1, "key": RECOVERY_KEY, "data": {
        "one": {"prev_mode": "auto", "snapshot": {"two": "auto"}, "restore_step": 0, "prev_setpoint": 15.0}}}

    await _recover(hass)

    assert other.modes == ["auto"]
    assert hass_storage[RECOVERY_KEY]["data"] == {}  # never switched back later by itself


async def test_a_heater_that_is_not_there_is_named_once_and_never_switched_later(hass, hass_storage, monkeypatch):
    calls = []

    async def record(call):
        calls.append(call.data["entity_id"])

    for service in ("set_hvac_mode", "set_temperature"):
        hass.services.async_register("climate", service, record)
    monkeypatch.setattr(panel_power_learn, "RELOAD_WAIT_S", 0)
    MockConfigEntry(domain=DOMAIN, entry_id="three", title="Heater three").add_to_hass(hass)  # not loaded
    told = []
    monkeypatch.setattr(panel_power_learn.persistent_notification, "async_create",
                        lambda hass, message, **kwargs: told.append(message))
    tested = _fake("climate.tested")
    hass.states.async_set("climate.tested", "heat", {"temperature": 22.0})
    hass.data[DOMAIN] = {"one": tested}
    hass_storage[RECOVERY_KEY] = {"version": 1, "minor_version": 1, "key": RECOVERY_KEY, "data": {
        "one": {"prev_mode": "auto", "snapshot": {"three": "heat"}, "restore_step": 0, "prev_setpoint": 15.0}}}

    await _recover(hass)
    assert tested.modes == ["auto"] and len(told) == 1 and "Heater three" in told[0]
    assert hass_storage[RECOVERY_KEY]["data"] == {}
    calls.clear()
    await _recover(hass)  # a later restart leaves everything as the user has it
    assert tested.modes == ["auto"] and not calls and len(told) == 1


async def test_a_device_that_never_followed_is_no_result(hass):
    with pytest.raises(RuntimeError, match="niet uit"):
        _check_followed({"on_asked": True, "on_seen": True, "off_asked": True, "off_seen": False})
    with pytest.raises(RuntimeError, match="niet aan"):
        _check_followed({"on_asked": True, "on_seen": False})
    _check_followed({"on_asked": True, "on_seen": True})  # manual: stopped while on
    # manual: "off" and then "stop" before the device reported it
    _check_followed({"mode": "manual", "on_asked": True, "on_seen": True, "off_asked": True,
                     "phases": [[0.0, True, None], [60.0, False, None], [61.5, False, None]]})


def _fake(source, mode="off", fail=False):
    ctrl = SimpleNamespace(backend_kind=BACKEND_ELECTRIC_SETPOINT, source=source, mode=mode, modes=[],
                           setpoint_backend=SimpleNamespace(remember_sent=lambda field, value: None))

    async def set_mode(new):
        if fail:
            raise HomeAssistantError("does not answer")
        ctrl.modes.append(new)
        ctrl.mode = new

    ctrl.set_mode = set_mode
    return ctrl


async def test_one_heater_that_fails_does_not_keep_the_others_off(hass, hass_storage, monkeypatch):
    hass.services.async_register("climate", "set_temperature", _refuse)
    monkeypatch.setattr(panel_power_learn, "TARGET_RETRY_S", 0)
    tested, broken, good = _fake("climate.tested"), _fake("climate.b", fail=True), _fake("climate.g")
    changed = _fake("climate.c", mode="heat")  # somebody switched this one during the measurement
    hass.data[DOMAIN] = {"one": tested, "broken": broken, "good": good, "changed": changed}
    entry = {"entry_id": "one", "prev_mode": "auto", "prev_setpoint": 15.0, "restore_step": 0,
             "snapshot": {"broken": "auto", "good": "auto", "changed": "auto"}}

    end = await _finish(hass, tested, entry, {"status": "klaar"})

    assert tested.modes == ["auto"] and good.modes == ["auto"] and changed.modes == []
    assert end["status"] == "fout" and end["error"] == NOT_ALL_BACK
    assert hass_storage.get(RECOVERY_KEY, {}).get("data", {}) == {}  # nothing lingers to override the user later


async def test_a_heater_removed_during_the_measurement_is_not_switched_on_again(hass, hass_storage):
    old, other = _fake("climate.tested"), _fake("climate.other")
    hass.data[DOMAIN] = {"two": other}  # "one" is gone
    entry = {"entry_id": "one", "prev_mode": "auto", "restore_step": 0, "snapshot": {"two": "auto"}}

    end = await _finish(hass, old, entry, {"status": "klaar"})

    assert old.modes == [] and other.modes == ["auto"]
    assert end["status"] == "klaar" and hass_storage.get(RECOVERY_KEY, {}).get("data", {}) == {}


async def test_the_meter_is_read_in_its_own_unit_and_a_lost_device_stops(hass, monkeypatch):
    ctrl = _fake("climate.tested")
    hass.data[DOMAIN] = {"one": ctrl}
    hass.states.async_set("sensor.p1", "2.5", {"unit_of_measurement": "kW"})
    hass.states.async_set("climate.tested", "off")
    entry = {"entry_id": "one"}
    read_watts, _ = _session(hass, ctrl, entry, "sensor.p1")
    assert read_watts() == 2500

    monkeypatch.setattr(panel_power_learn, "GONE_S", 0)
    hass.states.async_set("climate.tested", "unavailable")
    with pytest.raises(RuntimeError, match="niet bereikbaar"):
        read_watts()
    hass.data[DOMAIN] = {"one": _fake("climate.tested")}  # reloaded
    with pytest.raises(RuntimeError, match="opnieuw geladen"):
        read_watts()


async def test_a_manual_measurement_stops_when_nobody_looks(hass, hass_storage, monkeypatch):
    monkeypatch.setattr(panel_power_learn, "MANUAL_ALONE_S", 0)
    monkeypatch.setattr(panel_power_learn, "SAMPLE_S", 0.01)
    switched = []

    async def record(call):
        switched.append(call.data["hvac_mode"])

    hass.services.async_register("climate", "set_hvac_mode", record)
    ctrl = _fake("climate.tested")
    ctrl.values = {}
    hass.data[DOMAIN] = {"one": ctrl}
    hass.states.async_set("sensor.p1", "500")
    hass.states.async_set("climate.tested", "off")
    entry = {"entry_id": "one", "mode": "manual", "control": pl.ManualControl(), "prev_mode": "auto",
             "snapshot": {}, "restore_step": 0, "stand": None}

    await asyncio.wait_for(_measure_manual(hass, ctrl, entry, "sensor.p1"), 5)

    assert entry["auto_stopped"] == "alone" and switched[-1] == "off" and ctrl.modes == ["auto"]


async def _refuse(call):
    raise HomeAssistantError("refused")
