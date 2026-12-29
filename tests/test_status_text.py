"""The Control status sensor's state follows the Home Assistant language."""
import ast
from pathlib import Path

import pytest
from pytest_homeassistant.common import MockConfigEntry

from custom_components.virtual_climate_controller.const import CONF_HEATER_ENTITY, DOMAIN
from custom_components.virtual_climate_controller.status_text import translate

from .conftest import PHYSICAL

BASE = Path(__file__).parent.parent / "custom_components" / "virtual_climate_controller"
# The controller and its mixins: the only code that writes the controller's status.
SOURCES = ("controller.py", "eurom.py", "learning.py")
# What the parts of an f-string can be.
SAMPLES = {"desired": "high", "stage": "medium", "power": "low"}


def _is_status(target):
    return isinstance(target, ast.Attribute) and target.attr == "status" \
        and isinstance(target.value, ast.Name) and target.value.id == "self"


def _texts(node):
    """Every text an expression assigned to the status can give."""
    if isinstance(node, ast.Constant):
        yield node.value
    elif isinstance(node, ast.JoinedStr):
        yield "".join(part.value if isinstance(part, ast.Constant) else _sample(part.value) for part in node.values)
    elif isinstance(node, ast.IfExp):
        yield from _texts(node.body)
        yield from _texts(node.orelse)
    elif isinstance(node, ast.BoolOp):
        for value in node.values:
            yield from _texts(value)
    else:  # "why" and self._off_why(d): their texts are the returns of _off_why, read below
        assert ast.unparse(node) in ("why", "self._off_why(d)"), f"unknown status: {ast.unparse(node)}"


def _sample(expression):
    source = ast.unparse(expression)
    if source in SAMPLES:
        return SAMPLES[source]
    return "12:30" if "hold_until" in source else "21.5"


def statuses():
    found = set()
    for name in SOURCES:
        tree = ast.parse((BASE / name).read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.FunctionDef) and node.name == "_off_why":
                for ret in (n for n in ast.walk(node) if isinstance(n, ast.Return)):
                    found.update(t for t in _texts(ret.value) if t is not None)
            if not isinstance(node, ast.Assign):
                continue
            for target in node.targets:
                if _is_status(target):
                    found.update(_texts(node.value))
                elif isinstance(target, ast.Tuple):
                    for one, value in zip(target.elts, getattr(node.value, "elts", [])):
                        if _is_status(one):
                            found.update(_texts(value))
    return found


def test_every_status_has_a_dutch_text():
    found = statuses()
    assert len(found) > 20, found  # the reader above still finds them
    assert not sorted(s for s in found if translate(s, "nl") == s)


@pytest.mark.parametrize(("english", "dutch"), [
    ("Learning control: high", "Lerende regeling: Hoog"),
    ("Waiting for off", "Wacht op Uit"),
    ("Hand control on the Eurom until 07:05", "Handbediening op de kachel tot 07:05"),
    ("Setpoint 21.5 (zone, target 20 + 1.5 anticipation)", "Instelpunt 21,5 °C (doel 20 °C plus 1,5 °C vooruit)"),
    ("Setpoint 20 (no anticipation)", "Instelpunt 20 °C (niets vooruit)"),
    ("Something new", "Something new"),
])
def test_translate(english, dutch):
    assert translate(english, "nl") == dutch
    assert translate(english, "en") == english


@pytest.mark.parametrize("language", ["en", "nl"])
async def test_sensor_state(hass, eurom, language):
    hass.config.language = language
    entry = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: PHYSICAL}, title="Virtual Eurom")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][entry.entry_id]
    ctrl.status = "Learning control: high"
    ctrl.notify()
    await hass.async_block_till_done()
    state = hass.states.get("sensor.virtual_eurom_control_status")
    assert state.state == {"en": "Learning control: high", "nl": "Lerende regeling: Hoog"}[language]
    assert state.attributes["status_en"] == "Learning control: high"
