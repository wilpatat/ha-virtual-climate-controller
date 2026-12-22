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


def test_equal_priority_keeps_the_given_order():
    requests = [("a", 0, 1500.0), ("b", 0, 1500.0)]
    result = allocate_house_power(requests, 2000.0)
    assert result == {"a": 1500.0, "b": 500.0}


def test_nothing_left_grants_zero_not_negative():
    requests = [("a", 0, 2000.0), ("b", 1, 2000.0), ("c", 2, 2000.0)]
    result = allocate_house_power(requests, 2000.0)
    assert result == {"a": 2000.0, "b": 0.0, "c": 0.0}


def test_headroom_above_every_request_changes_nothing():
    requests = [("a", 0, 500.0), ("b", 1, 500.0)]
    assert allocate_house_power(requests, 10000.0) == {"a": 500.0, "b": 500.0}
