"""VCC-room: groups several devices (any backend_type) under one shared target.

A room is the Home Assistant Area of a device's VCC entry (the same one the
panel's room picker sets, see panel_settings.ws_set_area and
panel_data.room_area) - not a separate field, so there is only one "room"
concept, matching what the panel already groups heaters by.

Light route (see docs/design/ for the fuller room-model plan): each device
keeps its own, already-tested Controller and Learner untouched. A Room only
coordinates what must be shared across devices in the same physical room:
- one target, pushed to every member whenever any member's target changes;
- one room temperature reading, taken from whichever member has a room
  sensor group configured (first one found), so the others don't need their
  own;
- a way for a member to ask "is another device in this room heating right
  now", so a mix of backend types (e.g. a stage heater and a cv_zone valve)
  does not mistake a sibling's heat for an external disturbance.

A shared Learner (the room learning its total heat loss as one body, instead
of per device) is a deliberate next step, not part of this layer: see
docs/design/vcc-room-model.md.
"""


class Room:
    def __init__(self, area_id):
        self.area_id = area_id
        self.members = []

    def add(self, controller):
        if controller not in self.members:
            self.members.append(controller)
        controller.room = self

    def remove(self, controller):
        if controller in self.members:
            self.members.remove(controller)
        controller.room = None

    @property
    def empty(self):
        return not self.members

    @property
    def room_temperature(self):
        """The first member with a configured room sensor group speaks for the room;
        otherwise fall back to the first member's own reading (heater-minus-lead)."""
        with_sensors = [m for m in self.members if m.measurement.group]
        source = with_sensors[0] if with_sensors else (self.members[0] if self.members else None)
        return source.measurement.room_temperature if source else None

    def any_other_heating(self, controller):
        """Whether a sibling device is actively calling for heat right now.

        Used so one device's own Learner does not treat a sibling's heat
        output in the same room as an external disturbance.
        """
        for member in self.members:
            if member is controller:
                continue
            if member.actual_power not in ("off", "unknown"):
                return True
        return False

    async def broadcast_target(self, origin, value):
        """A member's target changed: apply the same value to every sibling.

        `_from_room=True` stops a sibling's own set_target from broadcasting
        again (which would bounce back and forth between the two devices).
        """
        for member in list(self.members):
            if member is origin:
                continue
            await member.set_target(value, _from_room=True)


def room_key(name) -> str:
    """Normalize a room name for grouping (case/whitespace should not create two rooms)."""
    return (name or "").strip().casefold()
