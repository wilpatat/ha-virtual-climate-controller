"""power_high_watts/room_max_power_watts are an electrical-heater concept
(see controller.py's _power_capped_stage, only called for BACKEND_STAGE): a
thermostatic valve or CV-zone has no wattage of its own, so it must not get
those two NumberEntity fields. The owner spotted this live (the mock radiator
valve, a cv_zone device, suddenly showed a "Stroom" settings category).
"""
from custom_components.virtual_climate_controller.const import (
    BACKEND_CV_ZONE,
    BACKEND_SETPOINT,
    BACKEND_STAGE,
)
from custom_components.virtual_climate_controller.number import SPECS, applicable_keys


def test_stage_backend_gets_every_spec():
    assert applicable_keys(BACKEND_STAGE) == list(SPECS)


def test_cv_zone_backend_has_no_power_limit_fields():
    keys = applicable_keys(BACKEND_CV_ZONE)
    assert "power_high_watts" not in keys
    assert "room_max_power_watts" not in keys
    # everything else a CV-zone device does use stays available
    assert "intervention" in keys
    assert "room_priority" in keys


def test_setpoint_backend_has_no_power_limit_fields():
    keys = applicable_keys(BACKEND_SETPOINT)
    assert "power_high_watts" not in keys
    assert "room_max_power_watts" not in keys
