"""Radiators without a valve, kept per HA room in the house settings (option A, 2026-12-25)."""
import pytest

from custom_components.virtual_climate_controller.backup import SYSTEM_MAJOR, validate_system
from custom_components.virtual_climate_controller.const import DOMAIN
from custom_components.virtual_climate_controller.room_settings import radiator_names


def test_radiator_names_strips_and_keeps_order():
    assert radiator_names([" Erker ", "Hal radiator"]) == ["Erker", "Hal radiator"]


def test_radiator_names_rejects_a_string_instead_of_a_list():
    with pytest.raises(ValueError):
        radiator_names("Erker")


def test_radiator_names_rejects_an_empty_name_and_duplicates():
    with pytest.raises(ValueError):
        radiator_names(["  "])
    with pytest.raises(ValueError):
        radiator_names(["Erker", "Erker "])


def test_radiator_names_limits_the_count():
    with pytest.raises(ValueError):
        radiator_names([f"radiator {i}" for i in range(21)])


def test_backup_rejects_radiators_that_are_not_an_object():
    data = {"system_major": SYSTEM_MAJOR, "domain": DOMAIN, "house": {"radiators_no_valve": "Erker"}, "devices": []}
    try:
        problems = validate_system(data)
    except ValueError as err:
        problems = [str(err)]
    assert any("radiators_no_valve" in str(problem) for problem in problems)
