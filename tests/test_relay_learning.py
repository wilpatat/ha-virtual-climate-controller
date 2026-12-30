"""Leren van het verbruik van een elektrische kachel uit de P1-meter (core/relay_learning.py)."""
from custom_components.virtual_climate_controller.core.relay_learning import (
    RelayObserver,
    learned_watts,
    step_estimates,
)


def _series(switches, base=300.0, step=1000.0, every=5.0, end=None, extra=None):
    """Een P1-reeks: base, plus `step` zolang het relais aan staat. switches is een lijst
    van (tijd, relais aan) voor elke schakeling; extra is een lijst van (tijd, W) die bovenop komt."""
    extra = extra or []
    end = end if end is not None else (switches[-1][0] + 120.0)
    rows, relay = [], False
    t = 0.0
    switch_at = {tt: on for tt, on in switches}
    while t <= end:
        if t in switch_at:
            relay = switch_at[t]
        bump = sum(w for tt, w in extra if t >= tt)
        rows.append((t, base + (step if relay else 0.0) + bump, relay))
        t += every
    return rows


def test_one_on_and_one_off_step_gives_the_measured_difference():
    series = _series([(100.0, True), (200.0, False)])
    estimates = step_estimates(series)
    assert [round(w) for _t, w in estimates] == [1000, 1000]


def test_steps_are_positive_for_switching_on_and_off():
    series = _series([(100.0, True), (200.0, False)], step=800.0)
    for _t, watts in step_estimates(series):
        assert watts > 0


def test_a_kettle_during_the_window_is_not_counted():
    # 2 kW piek op t=85, net voor de aan-schakeling op t=100: de voor-venster is onrustig.
    series = _series([(100.0, True), (200.0, False)], extra=[(85.0, 2000.0)])
    times = [t for t, _w in step_estimates(series)]
    assert 100.0 not in times


def test_too_few_readings_give_no_step():
    series = _series([(100.0, True)], every=60.0, end=160.0)
    assert step_estimates(series) == []


def test_few_steps_are_not_reliable():
    estimates = [(100.0, 1000.0), (200.0, 1010.0)]
    result = learned_watts(estimates)
    assert result["watts"] is None
    assert result["reliable"] is False
    assert result["steps"] == 2


def test_consistent_steps_are_reliable():
    estimates = [(100.0, 980.0), (200.0, 1010.0), (300.0, 1000.0), (400.0, 995.0)]
    result = learned_watts(estimates)
    assert result["reliable"] is True
    assert 990 <= result["watts"] <= 1010
    assert result["spread_fraction"] <= 0.2


def test_scattered_steps_are_not_reliable():
    estimates = [(100.0, 600.0), (200.0, 1400.0), (300.0, 1000.0), (400.0, 1000.0)]
    result = learned_watts(estimates)
    assert result["watts"] is not None
    assert result["reliable"] is False


def test_recorded_mock_pattern_with_2s_readings_is_reliable():
    # Het patroon van de systeemtest (2026-12-26): P1 elke 2 s, relais aan/uit op 96/128/160/194 s,
    # 1000 W extra per aan-stand, basislijn 5300 W.
    series = _series([(96.0, True), (128.0, False), (160.0, True), (194.0, False)], base=5300.0, every=2.0, end=230.0)
    estimates = step_estimates(series)
    assert [round(w) for _t, w in estimates] == [1000, 1000, 1000, 1000]
    assert learned_watts(estimates)["reliable"] is True


def test_end_to_end_recovers_the_real_draw():
    # Een kachel van 1000 W die vier keer aan en uit gaat, met een rustige P1 van 300 W.
    series = _series([(100.0, True), (200.0, False), (300.0, True), (400.0, False)], step=1000.0)
    result = learned_watts(step_estimates(series))
    assert result["reliable"] is True
    assert result["watts"] == 1000


def test_observer_learns_four_steps_of_1000w_from_samples():
    # Keuze 3, stap 1: de waarnemer krijgt P1 om de 2 s en het relais, en geeft dezelfde schatting.
    observer = RelayObserver()
    on_windows = [(100.0, 200.0), (300.0, 400.0), (500.0, 600.0)]
    for k in range(301):
        when = 2.0 * k
        on = any(a <= when < b for a, b in on_windows)
        observer.add(when, 6300.0 if on else 5300.0, on)
    estimate = observer.estimate()
    assert estimate["reliable"] is True
    assert estimate["watts"] == 1000
    assert estimate["steps"] >= 3


def test_observer_without_enough_readings_gives_no_estimate():
    observer = RelayObserver()
    assert observer.estimate() is None
    observer.add(0.0, 5300.0, False)
    observer.add(2.0, None, False)  # geen P1-waarde: niet bewaren
    assert observer.estimate() is None


def test_observer_keeps_only_the_newest_samples():
    observer = RelayObserver(max_samples=10)
    for k in range(50):
        observer.add(float(k), 5300.0, False)
    assert len(observer._samples) == 10
    assert observer._samples[0][0] == 40.0
