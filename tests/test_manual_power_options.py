"""Low/Medium/High in Manual power are an electrical-heater concept (see
controller.py's output_percent and _power_capped_stage, only meaningful for
BACKEND_STAGE): a thermostatic valve or CV-zone has no discrete power
stages, so it must not be offered them. The owner spotted this live (a
cv_zone device's "Handmatige stand" showed Low/Medium/High) and then asked
for the backend logic to match, not just the screen.
"""
from custom_components.virtual_climate_controller.const import (
    BACKEND_CV_ZONE,
    BACKEND_SETPOINT,
    BACKEND_STAGE,
)
from custom_components.virtual_climate_controller.controller import MANUAL_POWERS, manual_power_options


def test_stage_backend_gets_every_manual_power_stage():
    assert manual_power_options(BACKEND_STAGE) == MANUAL_POWERS


def test_cv_zone_backend_only_has_auto_and_off():
    assert manual_power_options(BACKEND_CV_ZONE) == ("auto", "off")


def test_setpoint_backend_only_has_auto_and_off():
    assert manual_power_options(BACKEND_SETPOINT) == ("auto", "off")
