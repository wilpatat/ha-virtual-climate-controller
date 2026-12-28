"""The boiler's gas maximum (m3 per hour, from the nameplate) is a house setting: it starts empty,
is kept in the house's own data and travels in the backup. The gas meter needle only moves with it.
VCC never guesses a value (see house.py)."""
from custom_components.virtual_climate_controller.backup import HOUSE_KEYS
from custom_components.virtual_climate_controller.house import House


def test_gas_maximum_starts_empty():
    assert House().gas_max_m3h is None
    assert House()._data()["gas_max_m3h"] is None


def test_gas_maximum_is_in_the_house_backup_keys():
    assert "gas_max_m3h" in HOUSE_KEYS
