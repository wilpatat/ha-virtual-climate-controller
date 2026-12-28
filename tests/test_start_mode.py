"""Een nieuw apparaat start op Auto; na een herstart blijft de bewaarde stand (zoals voorheen)."""

import pytest

from custom_components.virtual_climate_controller.controller import startup_mode


@pytest.mark.parametrize(
    ("stored", "expected"),
    [
        (None, "auto"),                     # nieuw apparaat: nog niets opgeslagen
        ({}, "auto"),                       # leeg bestand telt ook als nieuw
        ({"mode": "auto"}, "auto"),         # bewaarde Auto blijft Auto
        ({"mode": "off"}, "off"),           # bewaarde Uit blijft Uit na een herstart
        ({"target": 20.0}, "off"),          # oud bestand zonder stand: Uit, zoals voorheen
    ],
)
def test_startup_mode(stored, expected):
    assert startup_mode(stored) == expected
