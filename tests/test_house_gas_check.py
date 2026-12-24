"""V35 (bouwplan, 2026-12-23): the gas meter and the boiler's own gas (CH and tap water) must
run together. A difference above GAS_MISMATCH_M3H that lasts GAS_MISMATCH_MINUTES is a warning,
unless the owner says the meter also feeds other appliances. Nothing is guessed: a missing
boiler sensor means no check at all."""
from datetime import timedelta

from homeassistant.util import dt as dt_util

from custom_components.virtual_climate_controller.house import GAS_MISMATCH_MINUTES, House


def _house(hass, gas, ch, dhw):
    house = House()
    house.gas_sensor = "sensor.gas_meter"
    house.boiler = {"gas_ch": "sensor.ketel_gas_ch", "gas_dhw": "sensor.ketel_gas_dhw"}
    hass.states.async_set("sensor.gas_meter", str(gas), {"unit_of_measurement": "m³/h"})
    hass.states.async_set("sensor.ketel_gas_ch", str(ch), {"unit_of_measurement": "m³/h"})
    hass.states.async_set("sensor.ketel_gas_dhw", str(dhw), {"unit_of_measurement": "m³/h"})
    return house


def test_equal_meter_and_boiler_is_no_mismatch(hass):
    house = _house(hass, gas=1.2, ch=1.0, dhw=0.2)
    house.gas_check(hass, dt_util.utcnow())
    assert house._gas_diff_now == 0.0
    assert house._gas_mismatch_since is None


def test_difference_lasting_long_enough_is_a_warning(hass):
    house = _house(hass, gas=1.5, ch=1.0, dhw=0.2)
    house._gas_mismatch_since = dt_util.utcnow() - timedelta(minutes=GAS_MISMATCH_MINUTES + 1)
    house.gas_check(hass, dt_util.utcnow())
    warning = house._gas_warning()
    assert warning is not None
    assert warning["diff"] == 0.3


def test_difference_just_started_is_not_yet_a_warning(hass):
    house = _house(hass, gas=1.5, ch=1.0, dhw=0.2)
    house.gas_check(hass, dt_util.utcnow())
    assert house._gas_mismatch_since is not None
    assert house._gas_warning() is None


def test_other_appliances_on_the_meter_silences_the_warning(hass):
    house = _house(hass, gas=1.5, ch=1.0, dhw=0.2)
    house.gas_other_appliances = True
    house.gas_check(hass, dt_util.utcnow())
    assert house._gas_mismatch_since is None


def test_missing_boiler_sensor_means_no_check(hass):
    house = _house(hass, gas=1.5, ch=1.0, dhw=0.2)
    house.boiler = {"gas_ch": "sensor.ketel_gas_ch"}
    house.gas_check(hass, dt_util.utcnow())
    assert house._gas_diff_now is None
    assert house._gas_warning() is None
