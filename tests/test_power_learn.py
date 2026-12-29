"""Vermogen leren van een elektrische kachel (power_learn.py): de analyse en de runner, zonder HA."""
import asyncio
from dataclasses import replace

import pytest

from custom_components.virtual_climate_controller.power_learn import (
    Sample, analyze, run, validate,
)

STEP = 5.0


def series(cycles=3, phase=120.0, base=1000.0, heater=2000.0, first_on=False):
    """Een meting: het huis op `base` W, en er komt `heater` W bij als de kachel aan staat.

    De eerste fase is uit (zodat elke aan-fase een uit-fase voor zich heeft).
    """
    out, t = [], 0.0
    states = []
    for _ in range(cycles):
        states += [(False, phase), (True, phase)]
    states += [(False, phase)]
    for on, duration in states:
        for _ in range(int(duration // STEP)):
            out.append(Sample(t, base + (heater if on else 0.0), on))
            t += STEP
    return out


def cycles_with_extra(extra_per_cycle, phase=120.0, base=1000.0, heater=2000.0):
    """Zoals series(), maar elke aan-fase krijgt `extra_per_cycle[i]` W erbij (bv. een koelkast die aanspringt)."""
    out, t, i = [], 0.0, 0
    states = []
    for _ in extra_per_cycle:
        states += [(False, phase), (True, phase)]
    states += [(False, phase)]
    for on, duration in states:
        extra = 0.0
        if on:
            extra = extra_per_cycle[i]
            i += 1
        for _ in range(int(duration // STEP)):
            out.append(Sample(t, base + (heater + extra if on else 0.0), on))
            t += STEP
    return out


def test_a_cycle_with_an_outside_load_is_left_out_and_shown():
    # Cyclus 2 krijgt 800 W van een koelkast erbij: die valt buiten de tolerantie en telt niet mee.
    result = analyze(cycles_with_extra([0.0, 800.0, 0.0]))
    assert result.watts == pytest.approx(2000, abs=1)
    assert result.cycles == 2
    assert result.cycle_kept == (True, False, True)
    assert len(result.cycle_watts) == 3
    assert result.cycle_watts[1] == pytest.approx(2800, abs=1)
    assert "weggelaten" in result.note


def test_small_differences_between_cycles_are_all_kept():
    result = analyze(cycles_with_extra([0.0, 100.0, -50.0]))
    assert result.cycle_kept == (True, True, True)
    assert result.cycles == 3


def test_the_filter_is_off_with_fewer_than_three_cycles():
    result = analyze(cycles_with_extra([0.0, 800.0]))
    assert result.cycle_kept == (True, True)
    assert result.cycles == 2


def test_a_clean_heater_is_measured_and_reliable():
    result = analyze(series(cycles=3, heater=2000.0))
    assert result.watts == pytest.approx(2000, abs=1)
    assert result.cycles == 3
    assert result.reliability == "hoog"


def test_the_base_load_does_not_end_up_in_the_heater_value():
    result = analyze(series(cycles=3, base=3500.0, heater=1000.0))
    assert result.watts == pytest.approx(1000, abs=1)


def test_a_heater_too_small_to_see_is_not_measurable():
    result = analyze(series(cycles=3, heater=10.0))
    assert result.watts is None
    assert result.reliability == "niet meetbaar"


def test_a_single_cycle_is_only_low_reliability():
    result = analyze(series(cycles=1, heater=1500.0))
    assert result.watts == pytest.approx(1500, abs=1)
    assert result.reliability == "laag"


def test_no_usable_cycle_gives_no_value():
    # Alleen een aan-fase, zonder uit-fase ervoor of erna.
    samples = [Sample(i * STEP, 3000.0, True) for i in range(20)]
    result = analyze(samples)
    assert result.watts is None
    assert result.cycles == 0


def test_validate_keeps_the_choices_in_bounds():
    assert validate(3, 120, 120) is None
    assert validate(0, 120, 120) is not None
    assert validate(11, 120, 120) is not None
    assert validate(3, 4, 120) is not None
    assert validate(3, 5, 5) is None
    assert validate(3, 120, 2000) is not None


class Clock:
    def __init__(self):
        self.t = 0.0

    def now(self):
        return self.t

    async def sleep(self, seconds):
        self.t += seconds


def test_the_runner_switches_the_heater_per_phase_and_ends_off():
    clock = Clock()
    state = {"on": False}
    switches = []

    async def switch(on):
        state["on"] = on
        switches.append((clock.t, on))

    samples = asyncio.run(run(cycles=2, on_seconds=20, off_seconds=20, switch=switch,
                              read_watts=lambda: 1000.0 + (2000.0 if state["on"] else 0.0),
                              now=clock.now, sleep=clock.sleep, sample_every=STEP))
    # Een nulmeting (uit), dan twee cycli (aan, uit), plus de slotstand uit.
    assert [on for _, on in switches] == [False, True, False, True, False, False]
    assert state["on"] is False
    assert len(samples) == 20
    assert analyze(samples).watts == pytest.approx(2000, abs=1)


def test_the_manual_run_measures_what_the_user_switches_and_ends_off():
    from custom_components.virtual_climate_controller.power_learn import ManualControl, run_manual

    clock = Clock()
    control = ManualControl()
    switches = []

    async def switch(on):
        control.on = on
        switches.append(on)

    async def sleep(seconds):
        # De gebruiker zet de kachel na 20 s aan, na 60 s weer uit, en stopt de meting na 80 s.
        if clock.t >= 80:
            control.stopped = True
        elif clock.t >= 60 and control.on:
            await switch(False)
        elif 20 <= clock.t < 60 and not control.on:
            await switch(True)
        await clock.sleep(seconds)

    samples = asyncio.run(run_manual(control=control, switch=switch,
                                     read_watts=lambda: 1000.0 + (2000.0 if control.on else 0.0),
                                     now=clock.now, sleep=sleep, sample_every=STEP))
    assert samples and any(s.on for s in samples) and not all(s.on for s in samples)
    assert switches[-1] is False
    result = analyze(samples)
    assert result.watts is not None


def test_the_runner_switches_off_even_when_it_is_stopped_midway():
    clock = Clock()
    switches = []

    async def switch(on):
        switches.append(on)

    async def stop_sleep(seconds):
        raise asyncio.CancelledError()

    async def go():
        await run(cycles=3, on_seconds=60, off_seconds=60, switch=switch, read_watts=lambda: 1000.0,
                  now=clock.now, sleep=stop_sleep, sample_every=STEP)

    with pytest.raises(asyncio.CancelledError):
        asyncio.run(go())
    assert switches[-1] is False


def lagged_meter(delay, phase=15, cycles=3, base=230.0, heater=1000.0):
    """Elke seconde een meting van een meter die `delay` seconden achter het schakelen aan loopt."""
    states = [False] * phase + ([True] * phase + [False] * phase) * cycles
    return [Sample(float(t), base + (heater if t >= delay and states[t - delay] else 0.0), on)
            for t, on in enumerate(states)]


@pytest.mark.parametrize("delay", [0, 4, 8, 11])
def test_a_slow_meter_does_not_lower_the_measured_power(delay):
    # Eigenaar, 2026-12-28: bij fasen van 15 s kwam een kachel van 1000 W op 746 W uit.
    result = analyze(lagged_meter(delay))
    assert result.watts == pytest.approx(1000, abs=1)
    assert result.lag_s == delay
    assert result.cycles == 3
    # De tijden blijven die van het schakelen.
    assert result.cycle_start == (15.0, 45.0, 75.0)


def test_the_nameplate_window_leaves_out_a_cycle_even_with_two_cycles():
    result = analyze(cycles_with_extra([0.0, 800.0]), expected_watts=2000.0, margin_pct=25)
    assert result.window == (1500, 2500)
    assert result.cycle_kept == (True, False)
    assert result.watts == pytest.approx(2000, abs=1)
    assert "buiten het verwachte venster" in result.note


def test_no_cycle_inside_the_window_still_shows_what_was_measured():
    result = analyze(series(cycles=3, heater=2000.0), expected_watts=400.0)
    assert result.watts == pytest.approx(2000, abs=1)
    assert result.reliability == "laag" and result.cycles == 0
    assert result.cycle_kept == (False, False, False)


def _spiked(at, extra=600.0):
    """Drie cycli van 1000 W met een ander apparaat dat tijdens één Aan-fase meeloopt."""
    samples = lagged_meter(0)
    return [replace(s, watts=s.watts + extra) if at[0] <= s.t <= at[1] else s for s in samples]


def test_cutting_out_the_disturbed_piece_restores_the_value():
    on = [s for s in lagged_meter(0) if s.on]
    first = (on[0].t, on[0].t + 14)
    disturbed = analyze(_spiked((first[0] + 6, first[1])))
    assert disturbed.cycle_watts[0] > 1400
    cut = analyze(_spiked((first[0] + 6, first[1])), cuts=[(first[0], first[1])])
    assert cut.watts == pytest.approx(1000, abs=1)
    assert len(cut.cycle_watts) == 2


def test_the_user_can_switch_a_cycle_off_or_back_on():
    on = [s for s in lagged_meter(0) if s.on]
    moment = on[0].t + 5
    samples = _spiked((on[0].t, on[0].t + 14))
    automatic = analyze(samples)
    assert automatic.cycle_kept == (False, True, True)
    forced = analyze(samples, choices=[(moment, True)])
    assert forced.cycle_kept == (True, True, True) and forced.cycle_chosen == (True, False, False)
    assert "weggelaten" not in forced.note
    nothing = analyze(samples, choices=[(s.t, False) for s in on])
    assert nothing.watts is None and "uit" in nothing.note


def test_an_unsteady_on_phase_lowers_the_reliability():
    steady = analyze(lagged_meter(0))
    assert steady.reliability == "hoog" and steady.flat_pct == 100
    bumpy = [replace(s, watts=s.watts + (400 if s.on and int(s.t) % 2 else 0)) for s in lagged_meter(0)]
    result = analyze(bumpy)
    assert result.flat_pct < 70 and result.reliability == "laag"
    assert "schommelt" in result.note


def test_a_base_load_block_replaces_the_off_phases_it_covers():
    from custom_components.virtual_climate_controller import power_learn as learn
    # Two cycles; the first off phase is polluted (something else was still on).
    watts = [1100] * 6 + [500] * 6 + [180] * 6 + [520] * 6 + [180] * 6
    samples = [learn.Sample(i * 5.0, w, 6 <= i < 12 or 18 <= i < 24) for i, w in enumerate(watts)]
    assert learn.analyze(samples).cycle_base == (640, 180)
    # A block over the first cycle only: the second one keeps its own off phases.
    result = learn.analyze(samples, bases=[(30, 55, 180)])
    assert result.cycle_base == (180, 180)
    assert result.cycle_watts == (320, 340)
    # Per block its own level, and the last block on a cycle wins.
    assert learn.analyze(samples, bases=[(30, 55, 100), (90, 115, 200), (40, 45, 150)]).cycle_base == (150, 200)
    # With a block the on phase needs no off phase around it.
    assert learn.analyze(samples[6:12], bases=[(30, 55, 180)]).watts == 320


def test_another_stage_during_the_measurement_lowers_the_reliability():
    from custom_components.virtual_climate_controller import panel_power_learn as panel
    assert panel._stand_check({"seen": [("high", "high"), ("high", "high")]}, "high") == {
        "stand_ok_pct": 100, "stand_other": []}
    assert panel._stand_check({"seen": [("high", "high"), ("high", "off")]}, "high") == {
        "stand_ok_pct": 50, "stand_other": ["off"], "reliability": "laag"}
