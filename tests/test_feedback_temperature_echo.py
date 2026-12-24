"""A setpoint VCC sent itself, reported late by the cloud, is not a hand change on the Eurom.

feedback.py ignores a late echo of VCC's own command for HVAC mode and fan, but for the
temperature it only looked at a command still pending. Once that command was confirmed, a
late report of the same value counted as a dial change and was adopted as the target.
A real change of the dial to another value must still be taken over.
"""
from datetime import timedelta

from homeassistant.util import dt as dt_util


async def test_a_late_echo_of_own_setpoint_is_not_a_hand_change(hass, controller):
    feedback = controller.feedback
    feedback.command_sent("temperature", 17)
    feedback.state_changed({"temperature": 15}, {"temperature": 17})  # confirms the command
    assert "temperature" not in feedback.commands
    feedback.state_changed({"temperature": 16}, {"temperature": 17})  # late echo of 17
    assert "temperature" not in feedback._candidate
    assert not feedback.external


async def test_a_dial_change_to_another_value_is_still_a_hand_change(hass, controller):
    feedback = controller.feedback
    feedback.command_sent("temperature", 17)
    feedback.state_changed({"temperature": 15}, {"temperature": 17})
    feedback.state_changed({"temperature": 17}, {"temperature": 19})  # dial, not an echo
    assert feedback._candidate.get("temperature") == 19
    feedback.cancel_external()


async def test_an_old_setpoint_outside_the_window_counts_again(hass, controller):
    feedback = controller.feedback
    feedback.command_sent("temperature", 17)
    feedback.state_changed({"temperature": 15}, {"temperature": 17})
    feedback._recent["temperature"] = (17, dt_util.utcnow() - timedelta(seconds=600))
    feedback.state_changed({"temperature": 16}, {"temperature": 17})
    assert feedback._candidate.get("temperature") == 17
    feedback.cancel_external()
