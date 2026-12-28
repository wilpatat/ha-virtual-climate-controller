"""Pure vermogensrantsoenering (Huis-energie stap 3), zie core/power_allocation.py."""
from custom_components.virtual_climate_controller.core.power_allocation import allocate_house_power


def test_no_limit_grants_every_request_in_full():
    requests = [("woonkamer", 0, 2000.0), ("keuken", 0, 2000.0)]
    assert allocate_house_power(requests, None) == {"woonkamer": 2000.0, "keuken": 2000.0}


def test_lower_priority_goes_first_and_is_never_cut():
    requests = [("hal", 1, 800.0), ("woonkamer", 0, 2000.0)]
    result = allocate_house_power(requests, 2500.0)
    assert result["woonkamer"] == 2000.0
    assert result["hal"] == 500.0


def test_equal_priority_shares_fairly_not_first_come_takes_all():
    # Keuze 2 (de eigenaar 2026-12-26): gelijke prioriteit krijgt een eerlijk deel, niet "de eerste alles".
    requests = [("a", 0, 1500.0), ("b", 0, 1500.0)]
    result = allocate_house_power(requests, 2000.0)
    assert result == {"a": 1000.0, "b": 1000.0}


def test_equal_priority_small_request_leaves_the_rest_to_the_others():
    requests = [("a", 0, 500.0), ("b", 0, 2000.0)]
    assert allocate_house_power(requests, 2000.0) == {"a": 500.0, "b": 1500.0}


def test_equal_priority_three_heaters_share_what_small_ones_do_not_need():
    requests = [("a", 0, 300.0), ("b", 0, 2000.0), ("c", 0, 2000.0)]
    assert allocate_house_power(requests, 2000.0) == {"a": 300.0, "b": 850.0, "c": 850.0}


def test_equal_priority_is_order_independent():
    first = allocate_house_power([("a", 0, 2000.0), ("b", 0, 800.0)], 2000.0)
    second = allocate_house_power([("b", 0, 800.0), ("a", 0, 2000.0)], 2000.0)
    assert first == second == {"a": 1200.0, "b": 800.0}


def test_fair_share_never_exceeds_the_budget_or_the_request():
    requests = [("a", 0, 100.0), ("b", 0, 0.0), ("c", 0, 5000.0)]
    result = allocate_house_power(requests, 1000.0)
    assert result["b"] == 0.0
    assert result["a"] == 100.0
    assert result["c"] == 900.0
    assert sum(result.values()) <= 1000.0


def test_a_higher_priority_level_is_still_granted_in_full_before_a_fair_split_below():
    requests = [("hal", 0, 1000.0), ("a", 1, 2000.0), ("b", 1, 2000.0)]
    result = allocate_house_power(requests, 2500.0)
    assert result["hal"] == 1000.0
    assert result["a"] == 750.0
    assert result["b"] == 750.0


def test_nothing_left_grants_zero_not_negative():
    requests = [("a", 0, 2000.0), ("b", 1, 2000.0), ("c", 2, 2000.0)]
    result = allocate_house_power(requests, 2000.0)
    assert result == {"a": 2000.0, "b": 0.0, "c": 0.0}


def test_headroom_above_every_request_changes_nothing():
    requests = [("a", 0, 500.0), ("b", 1, 500.0)]
    assert allocate_house_power(requests, 10000.0) == {"a": 500.0, "b": 500.0}


# --- verdeling in hele stappen (levels) -------------------------------------------------------

LOW = 660.0


def test_stepped_36_heaters_that_all_want_low_get_31_low_and_5_off():
    # Het geval van 27 dec 2026: 36 Euroms willen Low, 21100 W over. Eerlijk in watt gaf 586 W aan
    # iedereen en dan krijgt niemand Low; in hele stappen krijgen er 31 Low (20460 W).
    requests = [(i, 0, LOW, [0.0, LOW]) for i in range(36)]
    result = allocate_house_power(requests, 21100.0)
    assert sum(1 for v in result.values() if v == LOW) == 31
    assert sum(1 for v in result.values() if v == 0.0) == 5
    assert sum(result.values()) <= 21100.0


def test_stepped_never_grants_more_than_requested_or_what_is_left():
    requests = [("a", 0, 0.0, [0.0, LOW]), ("b", 0, 2000.0, [0.0, LOW, 1320.0, 2000.0])]
    result = allocate_house_power(requests, 1000.0)
    assert result["a"] == 0.0
    assert result["b"] == 660.0
    assert sum(result.values()) <= 1000.0


def test_stepped_higher_priority_is_served_before_a_lower_one_gets_a_step():
    requests = [("hal", 0, 660.0, [0.0, 660.0]), ("a", 1, 2000.0, [0.0, 660.0, 1320.0, 2000.0])]
    result = allocate_house_power(requests, 1000.0)
    assert result["hal"] == 660.0
    assert result["a"] == 0.0


def test_stepped_gives_the_same_number_of_steps_in_any_order():
    # Welke kachel de stap krijgt als er maar één past, hangt van de volgorde van de lijst af (de eerste
    # gelijke krijgt hem). Het aantal stappen niet: dat is altijd hetzelfde.
    items = [("a", 0, LOW, [0.0, LOW]), ("b", 0, LOW, [0.0, LOW]), ("c", 0, LOW, [0.0, LOW])]
    for order in (items, list(reversed(items))):
        result = allocate_house_power(order, 1000.0)
        assert sorted(result.values()) == [0.0, 0.0, LOW]


def test_stage_levels_add_the_step_up_margin_only_above_what_the_heater_claims():
    from custom_components.virtual_climate_controller.core.power_limit import stage_levels

    # Claimt de kachel Low (660 W), dan kost Low zelf niets extra; Medium en High kosten de marge erbij.
    assert stage_levels([660.0, 1320.0, 2000.0], 660.0, 200.0) == [0.0, 660.0, 1520.0, 2200.0]
    # Claimt hij niets, dan kost elke stand de marge erbij.
    assert stage_levels([660.0], 0.0, 200.0) == [0.0, 860.0]
    assert stage_levels([660.0], 0.0, 0.0) == [0.0, 660.0]


def test_a_granted_step_is_one_the_heater_is_allowed_to_take():
    # Een toekenning die gelijk is aan de kosten van een stand, moet de kachel die stand ook geven
    # (stage_within_budgets eist de opschakelmarge; stage_levels rekent die erbij).
    from custom_components.virtual_climate_controller.core.power_limit import stage_levels, stage_within_budgets

    powers = {"off": 0, "low": 40, "medium": 60, "high": 100}
    high, margin = 2000.0, 200.0
    # Low = 800 W, Medium = 1200 W. Op 0 W claim kost elke stand de marge erbij.
    assert stage_levels([0.4 * high, 0.6 * high, high], 0.0, margin) == [0.0, 1000.0, 1400.0, 2200.0]
    # Toekenning 1000 W (= kosten van Low): Low mag, Medium niet.
    assert stage_within_budgets("medium", powers, high, 0.0, 1000.0, None, margin)[0] == "low"
    # Toekenning 1400 W (= kosten van Medium): Medium mag.
    assert stage_within_budgets("medium", powers, high, 0.0, 1400.0, None, margin)[0] == "medium"


def test_a_level_without_levels_still_uses_the_fair_split():
    # Zonder levels blijft het oude gedrag: eerlijk verdelen in watt.
    requests = [("a", 0, 1500.0), ("b", 0, 1500.0)]
    assert allocate_house_power(requests, 2000.0) == {"a": 1000.0, "b": 1000.0}


def test_a_low_request_with_the_step_up_margin_is_granted_not_skipped():
    # Regressie (27 dec 2026): met een gemeten P1 kost Low 660 + 200 W marge. Zonder de aanvraag in
    # dezelfde kosten (requested_cost) paste Low nooit, en bleven de kachels uit met 0 W.
    from custom_components.virtual_climate_controller.core import power_limit as pl

    levels = pl.stage_levels([660.0, 1200.0, 2000.0], 0.0, 200.0)
    request = pl.requested_cost(0.0, 660.0, 200.0)
    assert request == 860.0
    granted = pl.granted_for(
        "me",
        [("me", 0, 0.0, request, levels)] + [(i, 0, 0.0, request, levels) for i in range(35)],
        21100.0,
    )
    # 21100 W / 860 W per Low (incl. marge) = 24 kachels; de eerste krijgt dus Low (860 W), niet 0.
    assert granted >= 860.0 - 1e-6


def test_requested_cost_adds_the_margin_only_above_what_the_heater_claims():
    from custom_components.virtual_climate_controller.core import power_limit as pl

    assert pl.requested_cost(0.0, 660.0, 200.0) == 860.0  # stap omhoog: marge erbij
    assert pl.requested_cost(660.0, 660.0, 200.0) == 660.0  # al op Low: geen marge
    assert pl.requested_cost(0.0, 0.0, 200.0) == 0.0  # uit blijft uit
    assert pl.requested_cost(0.0, 660.0, 0.0) == 660.0  # geen marge (kamergrens)
