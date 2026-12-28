"""De bedien-opties per apparaat op de vermogentest: een Eurom heeft de standen die zijn kachel aanbiedt;
een elektrisch apparaat heeft geen standen (alleen aan en uit)."""

from types import SimpleNamespace

from custom_components.virtual_climate_controller import power_learn as pl

from custom_components.virtual_climate_controller.const import BACKEND_ELECTRIC_SETPOINT, BACKEND_STAGE, DOMAIN
from custom_components.virtual_climate_controller.panel_power_learn import RECOVERY_KEY, RESTORE_TIMEOUT_S, _recover, _any_running, _may_cancel, _probe_setpoint, _record, _restore_timeout, _settings, _stands, _to_restore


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


def test_only_heaters_that_were_on_are_restored_and_the_limit_grows_with_the_steps():
    snapshot = {f"h{i}": "auto" for i in range(40)} | {"uit": "off"}
    entry = {"snapshot": snapshot, "restore_step": 5}
    assert len(_to_restore(entry)) == 40
    # 40 kachels met 5 s ertussen duurt 200 s: de limiet moet daar ruim boven liggen.
    assert _restore_timeout(entry) > 40 * 5
    assert _restore_timeout({"snapshot": snapshot, "restore_step": 0}) == RESTORE_TIMEOUT_S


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
    _record(entry, first, 0.0)
    entry["stand"] = "high"
    _record(entry, first, 25.0)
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
