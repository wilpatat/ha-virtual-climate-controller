"""One way to schedule timers.

Home Assistant runs a timer action in a worker thread unless it is marked as a
callback; there async_create_task raises and control silently stops (the 0.6.2
stall). Every timer goes through call_later, which always marks it.
"""
from homeassistant.core import callback, is_callback
from homeassistant.helpers.event import async_call_later


def call_later(hass, delay, action):
    """Run action(now) on the event loop after delay seconds; returns a cancel function."""
    if not is_callback(action):
        inner = action

        @callback
        def action(now):
            inner(now)

    return async_call_later(hass, max(0.0, float(delay)), action)
