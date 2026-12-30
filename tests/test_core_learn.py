"""Learning control in the core: learner, advice, mixing, blocks."""
from custom_components.virtual_climate_controller.core.learn import (
    Advisor,
    Executor,
    Learner,
    forecast_room,
    mix,
    stage_pair,
)


def _feed(learner, minutes, *, power, room, outdoor, step=30, rise=0.0, usable=True):
    for _ in range(int(minutes * 60 / step)):
        learner.observe(step, power=power, room=room, outdoor=outdoor, usable=usable)
        room += rise * step / 3600
    return room


def test_learns_loss_factor_from_steady_periods():
    learner = Learner()
    # Low (40 %) holds 18 °C at 6 °C outside: q = 40 / 12.
    _feed(learner, 6 * 60, power=40, room=18.0, outdoor=6.0)
    base, source = learner.base_power(18.0, 6.0)
    assert abs(base - 40.0) < 2.0
    assert "learned" in source
    assert learner.samples == 12
    # Colder outside needs more: q * (18 - 0).
    assert learner.base_power(18.0, 0.0)[0] > 55


def test_skips_heating_by_another_source_and_unsteady_rooms():
    learner = Learner()
    _feed(learner, 61, power=0, room=17.0, outdoor=6.0, usable=False)  # off for an hour
    _feed(learner, 60, power=0, room=17.0, outdoor=6.0, rise=1.0)  # central heating
    assert learner.samples == 0
    assert learner.skipped.get("other heat source")
    _feed(learner, 60, power=100, room=15.0, outdoor=6.0, rise=2.0)  # warming up
    assert learner.samples == 0
    _feed(learner, 60, power=40, room=18.0, outdoor=6.0, usable=False)
    assert learner.samples == 0


def test_rise_in_first_hour_after_off_is_not_another_heat_source():
    learner = Learner()
    _feed(learner, 30, power=40, room=18.0, outdoor=6.0)
    # Just switched off: the estimate still settles upward. Not a disturbance.
    room = _feed(learner, 50, power=0, room=18.0, outdoor=6.0, rise=0.6)
    assert not learner.skipped.get("other heat source")
    # Still rising more than an hour after off: another heat source.
    _feed(learner, 30, power=0, room=room, outdoor=6.0, rise=0.6)
    assert learner.skipped.get("other heat source")
    # Heating again resets the clock: the next switch-off has its own grace hour.
    fresh = Learner()
    _feed(fresh, 70, power=0, room=18.0, outdoor=6.0, usable=False)
    _feed(fresh, 10, power=40, room=18.0, outdoor=6.0, usable=False)
    _feed(fresh, 50, power=0, room=18.0, outdoor=6.0, rise=0.6, usable=False)
    assert not fresh.skipped.get("other heat source")


def test_a_quiet_band_does_not_fade_on_its_own():
    """A band only decays, from its own last sample, once a new sample for it
    arrives - time passing while other bands are learned (or nothing is
    learned at all) does not fade a band nobody has measured again."""
    learner = Learner()
    _feed(learner, 2 * 60, power=40, room=18.0, outdoor=6.0)
    weight = learner.weight(6.0)
    # A week with no usable sample at all for band 6: untouched, so unchanged.
    _feed(learner, 7 * 24 * 60, power=0, room=18.0, outdoor=6.0, step=600, usable=False)
    assert learner.weight(6.0) == weight
    # A week learning a *different* band: band 6 still untouched.
    _feed(learner, 7 * 24 * 60, power=60, room=18.0, outdoor=0.0, step=600)
    assert learner.weight(6.0) == weight
    # Only once a new sample for band 6 itself arrives does it decay (by the
    # time since its own last sample) and then pick back up.
    _feed(learner, 2 * 60, power=40, room=18.0, outdoor=6.0)
    assert weight / 2 < learner.weight(6.0) < weight * 2


def test_half_life_decays_a_band_from_its_own_last_sample():
    learner = Learner()
    _feed(learner, 2 * 60, power=40, room=18.0, outdoor=6.0)
    weight = learner.weight(6.0)
    # A week passes with nothing learned anywhere, then one more sample at
    # band 6: that sample's own gap (one half-life) halves what came before.
    _feed(learner, 7 * 24 * 60, power=0, room=18.0, outdoor=6.0, step=600, usable=False)
    _feed(learner, 30, power=40, room=18.0, outdoor=6.0, step=600)
    assert abs(learner.weight(6.0) - (weight / 2 + 1)) < 0.1


def test_reset_and_restore():
    learner = Learner()
    _feed(learner, 2 * 60, power=40, room=18.0, outdoor=6.0)
    learner.reset()
    assert learner.base_power(18.0, 6.0)[1] == "default"
    restored = Learner.from_dict({"sums": {"6": [2.0, 6.0]}, "samples": 2})
    assert restored.samples == 2


def test_advice_matches_design_example():
    """Design example: base 40 %, Kp 30 %/°C × shortfall 0.3 = 9 %, slow +3 % → 52 %."""
    advisor = Advisor(slow=3.0)

    class Fixed:
        def base_power(self, target, outdoor):
            return 40.0, "fixed"

    advice = advisor.advise(Fixed(), target=17.0, room=16.7, outdoor=4.0)
    assert round(advice.correction, 1) == 9.0
    assert round(advice.percent, 1) == 52.0


def test_mixing_and_off_stays_off():
    assert mix(40, 52, 0.0, 0.3) == (40, "mixed")
    assert mix(40, 52, 1.0, 0.3)[0] == 52
    assert mix(40, 52, 0.5, 0.3)[0] == 46
    assert mix(0, 52, 0.25, 0.3)[0] == 0          # off stays off below 50 %
    assert mix(0, 52, 0.5, 0.3)[0] == 26          # from 50 % the learned share continues
    assert mix(0, 52, 1.0, 0.3)[0] == 52
    assert mix(0, 52, 1.0, -0.1)[0] == 52         # a little above target the advice itself is lower
    assert mix(0, 52, 1.0, -0.4)[0] == 0          # never well above target


def test_blocks_between_adjacent_stages():
    assert stage_pair(52) == ("low", "medium")
    assert stage_pair(20) == ("off", "low")
    assert stage_pair(80) == ("medium", "high")
    ex = Executor()
    stages = [ex.stage(52, 60) for _ in range(30)]
    assert stages.count("medium") == 18 and stages.count("low") == 12
    assert ex.plan.describe() == "18 min medium, 12 min low"


def test_short_shares_carry_over_as_rest():
    ex = Executor()
    stages = [ex.stage(44, 60) for _ in range(120)]  # 6 min medium per block wanted: 4 blocks
    assert stages.count("medium") == 24  # whole minutes across blocks are kept
    ex = Executor()
    stages = [ex.stage(42, 60) for _ in range(120)]  # 3 min per block: below minimum
    medium = stages.count("medium")
    assert 10 <= medium <= 12 and all(
        run >= 5 for run in _runs(stages, "medium")
    )


def _runs(stages, stage):
    runs, count = [], 0
    for s in stages + [None]:
        if s == stage:
            count += 1
        elif count:
            runs.append(count)
            count = 0
    return runs


def test_forecast_moves_towards_equilibrium():
    # q = 40 / 10: full power heats, no power cools, 40 % holds 18 °C at 8 °C outside.
    hold = forecast_room(18.0, 8.0, 18.0, 40.0, lambda t: 40.0)
    heat = forecast_room(18.0, 8.0, 18.0, 40.0, lambda t: 100.0)
    cool = forecast_room(18.0, 8.0, 18.0, 40.0, lambda t: 0.0)
    assert [p[0] for p in hold] == list(range(0, 65, 5))
    assert all(p[1] == 18.0 for p in hold)
    assert 19.3 < heat[-1][1] < 19.6   # about 1.5 °C per hour at full power
    assert 16.9 < cool[-1][1] < 17.1   # about 1 °C per hour without heat


def test_executor_uses_the_heaters_stage_powers():
    from custom_components.virtual_climate_controller.core.band import stage_powers
    powers = stage_powers(30, 50)
    assert stage_pair(45, powers) == ("low", "medium")
    assert stage_pair(35, powers) == ("low", "medium")
    assert stage_pair(25, powers) == ("off", "low")
    ex = Executor(powers=powers)
    ex.stage(40, 0)  # halfway between Low 30 and Medium 50
    assert (ex.plan.lower, ex.plan.upper) == ("low", "medium")
    assert abs(ex.plan.upper_seconds - 15 * 60) < 1


def test_no_learning_while_the_room_sits_well_above_its_target():
    """Real exports (2026-12): a room on a frost target of 7 °C sits steady at 15-17 °C
    with the heater off. Learning q = 0 from that made the learned base power far too
    low once the room was heated again; such windows are skipped now."""
    learner = Learner()
    for _ in range(4 * 6):  # two hours in 5-minute steps
        learner.observe(300, power=0, room=16.0, outdoor=6.0, usable=True, target=7.0)
    assert learner.samples == 0
    assert learner.last_reason == "room above target"
    assert learner.skipped.get("room above target")

    # Near the target the same steady room is learned from as before.
    for _ in range(4 * 6):
        learner.observe(300, power=20, room=19.2, outdoor=6.0, usable=True, target=19.0)
    assert learner.samples > 0
    assert learner.base_power(19.0, 6.0)[0] > 10


def test_zero_only_bands_from_before_the_above_target_rule_are_dropped_once():
    """Older learned data (0.9.x, early 0.10) could hold bands with nothing but q = 0, learned on
    a frost target with the heater off. Those go once on load; a band with real values stays,
    and after the clean-up a new zero is kept."""
    old = {"sums": {"4": [3.0, 0.0], "6": [2.0, 3.0], "8": [1.5, 0.0]}, "samples": 40,
           "since": {"4": 10.0, "6": 20.0, "8": 30.0}}
    learner = Learner.from_dict(old)
    assert learner.sums == {"6": [2.0, 3.0]}
    assert learner._since == {"6": 20.0}
    stored = learner.to_dict()
    assert stored["zero_bands_cleaned"] is True

    stored["sums"]["10"] = [1.0, 0.0]
    again = Learner.from_dict(stored)
    assert again.sums["10"] == [1.0, 0.0]


def test_over_target_stops_at_the_margin_and_resumes_only_well_below_it():
    from custom_components.virtual_climate_controller.core.learn import mix, over_target

    held = False
    seen = []
    for room in (19.2, 19.3, 19.29, 19.3, 19.2, 19.11, 19.09, 19.2):
        held = over_target(held, 19 - room)
        seen.append(held)
    assert seen == [False, True, True, True, True, True, False, False]
    # Held: no learned share, even though the room is just under the margin.
    assert mix(0.0, 45.0, 1.0, -0.29, held=True)[0] == 0.0
    assert mix(0.0, 45.0, 1.0, -0.29)[0] == 45.0


def test_loss_factor_the_panel_graph_draws():
    """The graph repeats this rule; the same numbers are in tests/js/test_vcc_loss_curve.mjs."""
    learner = Learner()
    learner.sums = {"6": [6, 6 * 5.8], "8": [0.3, 0.3 * 8.2], "10": [30, 30 * 2.0]}

    def q(outdoor):
        return round(learner.base_power(19.0, outdoor)[0] / (19.0 - outdoor), 3)

    assert [q(t) for t in (7.9, 8.1, -4.0, 10.0)] == [5.662, 2.697, 2.697, 2.033]
