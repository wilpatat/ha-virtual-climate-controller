"""Pure gas-opsplitsing (Huis-energie), zie core/gas_split.py."""
from custom_components.virtual_climate_controller.core.gas_split import split_gas_for_hot_water


def test_none_when_any_input_is_missing():
    assert split_gas_for_hot_water(None, 5.0, 0.002) is None
    assert split_gas_for_hot_water(2.0, None, 0.002) is None
    assert split_gas_for_hot_water(2.0, 5.0, None) is None


def test_splits_proportionally_to_hot_water_flow():
    # 5 l/min * 60 = 300 l/h, * 0.002 m3/l = 0.6 m3/h voor tapwater
    result = split_gas_for_hot_water(2.0, 5.0, 0.002)
    assert result == {"gas_for_hot_water": 0.6, "gas_for_heating": 1.4}


def test_no_hot_water_flow_is_all_heating():
    result = split_gas_for_hot_water(1.5, 0.0, 0.002)
    assert result == {"gas_for_hot_water": 0.0, "gas_for_heating": 1.5}


def test_tapwater_never_claims_more_than_the_total_gas_rate():
    # grote kraan, kleine gasmeting (bv. net na opstarten): geen negatief verwarmen
    result = split_gas_for_hot_water(0.3, 20.0, 0.01)
    assert result == {"gas_for_hot_water": 0.3, "gas_for_heating": 0.0}
