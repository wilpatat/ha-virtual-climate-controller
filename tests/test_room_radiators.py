"""V37 (bouwplan, 2026-12-23): radiators without a valve are a room setting - names only.
VCC drives none of them, so they cannot change a room's demand or SAT's view of it."""
import pytest

from custom_components.virtual_climate_controller import room_settings as rs


def test_radiators_default_to_an_empty_list():
    assert rs.defaults()[rs.RADIATORS] == []
    assert rs.RADIATORS in rs.ROOM_KEYS


def test_names_are_stripped_and_kept_in_order():
    assert rs.normalize(rs.RADIATORS, [" Woonkamer links ", "Slaapkamer"]) == ["Woonkamer links", "Slaapkamer"]


@pytest.mark.parametrize("bad", [
    "Woonkamer",                      # not a list
    [123],                            # not a string
    ["  "],                            # empty name
    ["A", "A"],                       # listed twice
    ["x" * 41],                       # too long
    [f"r{i}" for i in range(rs.MAX_RADIATORS + 1)],  # too many
])
def test_invalid_values_are_refused(bad):
    with pytest.raises(ValueError):
        rs.normalize(rs.RADIATORS, bad)


def test_a_room_saved_before_v37_gets_the_empty_list():
    values, found = rs.from_saved({"intervention": 50})
    assert values[rs.RADIATORS] == []


def test_text_shows_names_or_none():
    assert rs.text(rs.RADIATORS, ["A", "B"]) == "A, B"
    assert rs.text(rs.RADIATORS, []) == "none"
