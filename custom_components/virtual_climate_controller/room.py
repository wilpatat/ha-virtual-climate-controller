"""VCC-room: groups several devices (any backend_type) under one shared target
and one shared, room-level understanding of how much heat the room needs.

A room is the Home Assistant Area of a device's VCC entry (the same one the
panel's room picker sets, see panel_settings.ws_set_area and
panel_data.room_area) - not a separate field, so there is only one "room"
concept, matching what the panel already groups heaters by.

Architecture (see docs/design/setpoint-thermostats.md, "Bijgesteld
2026-12-14"): the room learns how much heat it needs - one shared Learner,
modelling heat loss per outdoor band and thermal inertia for the room as a
whole, replacing each device's own, separate Learner. Each device still
knows its own behaviour - its own Advisor (kp/ki, its own slow-correction:
devices can reasonably respond at different speeds), its own band thresholds,
and its own translation of a 0-100 % demand into its own actuation (a stage,
a continuous setpoint, a valve position). The room does not yet distribute
that demand by device capacity ("the valve already covers it, so the Eurom
can stay off") - every member gets the same demand and decides for itself;
capacity-aware distribution is a deliberate future step on top of this, not
part of it. A future "house" layer, distributing shared resources (a boiler)
across rooms, is intended to sit above Room the same way - see the
development plan.

A Room also coordinates what must be shared beyond the Learner:
- one target, pushed to every member whenever the room's target changes; a setpoint set by
  hand on one device itself is that device's own deviation until the room target is set
  again (bouwplan V27, Controller.deviating);
- one room temperature reading, taken from whichever member has a room
  sensor group configured (first one found), so the others don't need their
  own;
- a way for a member to ask "is another device in this room heating right
  now", so a mix of backend types (e.g. a stage heater and a cv_zone valve)
  does not mistake a sibling's heat for an external disturbance - this is
  also what keeps the shared Learner's samples clean: it only ever observes
  during a window where a single member is actually heating (learning_usable
  already excludes every other window), so there is no need to combine
  several devices' own percentages into one number.
- one set of room settings (room_settings.py: intervention factor, strategy, Keep learning,
  House priority, room power limit, room sensors), stored once, in the room's own Store -
  never a copy per device (bouwplan V24).
"""
from homeassistant.helpers.storage import Store

from . import room_settings as rs
from .const import BACKEND_STAGE
from .core.learn import Learner

STORAGE_VERSION = 1


def speaking_first(members):
    """The members in the order they speak for their room: one that is switched off
    (thermostat or manual stage Off) computes no demand, so it speaks last."""
    return sorted(members, key=lambda m: getattr(m, "mode", None) == "off" or getattr(m, "fan", None) == "off")


class Room:
    def __init__(self, area_id):
        self.area_id = area_id
        self.members = []
        self.learner = Learner()
        self._store = None
        self._loaded = False
        # True while this room has never stored a learner of its own (see
        # seed_from_members): after an upgrade from 0.9.x, when a device only
        # had its own learned data, or for a room that was just created.
        self._unseeded = False
        # The room's own settings (room_settings.py). _settings_stored: the room's store
        # had them; until then adopt_settings takes them from a member, once.
        self.settings = rs.defaults()
        # The last target set for the whole room (broadcast_target); None until then, when
        # the first member that follows the room speaks for it (target).
        self._target = None
        self._settings_store = None
        self._settings_stored = False

    def add(self, controller):
        if controller not in self.members:
            self.members.append(controller)
        controller.room = self
        controller.learner = self.learner

    def remove(self, controller):
        if controller in self.members:
            self.members.remove(controller)
        controller.room = None
        controller.learner = controller._own_learner

    @property
    def empty(self):
        return not self.members

    async def ensure_loaded(self, hass):
        """Load this room's shared learner from storage, once. Idempotent so
        _sync_rooms can call it every time a room is touched."""
        if self._loaded:
            return
        self._loaded = True
        self._store = Store(hass, STORAGE_VERSION, f"virtual_climate_controller_room_{self.area_id}_learned")
        try:
            data = await self._store.async_load()
            if data:
                self.learner = Learner.from_dict(data)
            else:
                self._unseeded = True
        except Exception:  # broken learned data never breaks control
            self.learner = Learner()
        for member in self.members:
            member.learner = self.learner
        self._settings_store = Store(hass, STORAGE_VERSION, f"virtual_climate_controller_room_{self.area_id}_settings")
        try:
            data = await self._settings_store.async_load()
        except Exception:  # broken settings never break control: the defaults count
            data = None
        if data:
            self.settings, _found = rs.from_saved(data)
            self._settings_stored = True

    async def adopt_settings(self, hass):
        """Give the room its settings, and take every member's own copy away.

        A room without stored settings (just created, or the upgrade from 0.10.0b2, when
        every device still stored its own) takes them from its first member that stored
        any (else its first member). A member that still stored its own (that upgrade, or a
        device that just joined from being a room of one) takes the room's: one notice
        lists where it differed, then its own copy is removed from its store (its save()
        leaves room settings out while it is in a room)."""
        if not self.members:
            return
        stored = [m for m in self.members if getattr(m, "_room_settings_pending", False)]
        source = None
        if not self._settings_stored:
            source = stored[0] if stored else self.members[0]
            self.settings = rs.clone(source._own_room)
            await self.save_settings(hass)
        report = []
        for member in stored:
            if member is not source:
                changes = rs.differences(member._own_room, self.settings)
                if changes:
                    report.append((member.name, changes))
            member._room_settings_pending = False
            await member.save()
        if report:
            rs.notify(hass, self, source.name if source else None, report)

    async def save_settings(self, hass):
        if self._settings_store is None:
            self._settings_store = Store(hass, STORAGE_VERSION, f"virtual_climate_controller_room_{self.area_id}_settings")
        await self._settings_store.async_save(rs.clone(self.settings))
        self._settings_stored = True

    async def set_setting(self, hass, key, value):
        """Change one room setting (already normalized): saved once, then every member acts
        on it. Returns whether it changed."""
        return await self.set_settings(hass, {key: value})

    async def set_settings(self, hass, values):
        old = rs.clone(self.settings)
        changed = [key for key in rs.ROOM_KEYS if key in values and self.settings.get(key) != values[key]]
        if not changed:
            return False
        for key in changed:
            self.settings[key] = rs.clone(values[key])
        await self.save_settings(hass)
        for member in list(self.members):
            for key in changed:
                await member.room_setting_changed(key, old.get(key))
        return True

    async def seed_from_members(self, hass):
        """A room without stored learned data of its own starts from what its
        members already learned, instead of from nothing.

        Upgrading from 0.9.x is the case this exists for: then every device
        only had its own learned loss numbers, and the room's store did not
        exist yet, so the room started empty and learning control at an
        intervention factor above 0 silently lost its advice. The member with
        the most learned samples wins (a copy, so the device's own backup
        stays its own). Only while the room has learned nothing itself and
        never saved: a deliberate reset saves an empty learner, and that
        stays empty.
        """
        if not self._unseeded:
            return
        if self.learner.samples:
            self._unseeded = False
            return
        own = [m._own_learner for m in self.members
               if getattr(m, "_own_learner", None) is not None and m._own_learner.samples]
        if not own:
            return  # nothing to take over yet; a member that joins later may have some
        best = max(own, key=lambda learner: learner.samples)
        self.learner = Learner.from_dict(best.to_dict())
        for member in self.members:
            member.learner = self.learner
        self._unseeded = False
        await self.save_learner(hass)

    async def save_learner(self, hass):
        if self._store is None:
            self._store = Store(hass, STORAGE_VERSION, f"virtual_climate_controller_room_{self.area_id}_learned")
        await self._store.async_save(self.learner.to_dict())

    @property
    def room_temperature(self):
        """The first member with a configured room sensor group speaks for the room;
        otherwise fall back to the first member's own reading (heater-minus-lead)."""
        with_sensors = [m for m in self.members if m.measurement.group]
        source = with_sensors[0] if with_sensors else (self.members[0] if self.members else None)
        return source.measurement.room_temperature if source else None

    @property
    def demand_percent(self):
        """The room's own demand (fase 5's CV-overzicht already uses this same
        "any member speaks for the room" rule, see panel_data.rooms_overview):
        every member already computes the same room-wide demand (fase 4), so
        the first one with a value stands for the room."""
        for member in speaking_first(self.members):
            if member.demand_percent is not None:
                return member.demand_percent
        return None

    @property
    def output_percent(self):
        """What the room is actually delivering right now (fase 4d): the
        highest of its members' own output_percent, since any one of them
        already heating means the house's shared resource is in use for
        this room."""
        values = [m.output_percent for m in self.members if m.output_percent is not None]
        return max(values) if values else None

    @property
    def house_priority(self):
        """The room's own House priority (one of its room settings)."""
        return self.settings.get("house_priority", 0) or 0

    @property
    def max_power_watts(self):
        """Stap 3 (Huis-energie): this room's own max vermogen (Watt) of its
        groep/zekering, one of its room settings. None (0, the default) means no
        limit - the safe default until the owner configures a real breaker capacity."""
        return self.settings.get("room_max_power_watts") or None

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

    def unknown_heat_next_to_heater(self, controller):
        """A heating valve or thermostat in a room with a heater with stages: how much it gives
        is unknown, so what the room needs cannot be learned now. Only for that: the heater's
        own checks (does its sensor read too warm) go on."""
        return bool(self._stage_members()) and any(
            m is not controller and m.backend_kind != BACKEND_STAGE and m.heating_now for m in self.members)

    def _stage_members(self):
        return [m for m in self.members if getattr(m, "backend_kind", None) == BACKEND_STAGE]

    def feeds_learner(self, controller):
        """Whether this device's measurement goes into the shared learner now.

        One device feeds it (design "de ruimte leert", 2026-12-14): the heater
        with stages that heats, else one that may learn. When every member fed
        it, one that could not learn threw away what the others had collected,
        so a room with two devices hardly learned. A room with only valves or
        thermostats is left as it was: they know no power.
        """
        stages = self._stage_members()
        if not stages:
            return True
        for member in stages:
            if member.heating_now:
                return member is controller
        usable = [m for m in stages if m.learning_usable[0]]
        return (usable or stages)[0] is controller

    def allocate(self, controller, demand):
        """Fase 4c: let a higher-priority sibling's own output reduce what
        this member is asked to add, instead of every member reacting to
        the same full room demand independently (fase 4's current, simpler
        behaviour). A sibling's `room_priority` (lower goes first) decides
        the order; `output_percent` is the same generic 0-100 unit as
        demand_percent, but measured (what a device is actually delivering)
        instead of requested, so this works across backend_kind - a stage
        already at High "covers" a valve's demand the same way a valve
        already pushing its full anticipation margin covers a stage's.

        Equal priority (the default, 0 for every device) covers nobody, so
        this is a no-op unless a priority is deliberately set - the fase 4d
        house layer is meant to apply the same idea one level up, across
        rooms sharing one resource, without this layer needing to change.
        """
        if demand is None:
            return demand
        own_priority = controller.values.get("room_priority", 0)
        higher = [m for m in self.members if m is not controller and m.values.get("room_priority", 0) < own_priority]
        covered = sum((m.output_percent or 0) for m in higher)
        return max(0.0, demand - covered)

    def forget_target(self):
        """The target last set for the room no longer counts (a restore replaces it)."""
        self._target = None

    @property
    def target(self):
        """The room's target: the last one set for the room, else that of the first member
        that follows the room (not deviating), else the room target a deviating member last
        followed (stored, so it survives a restart), else the first member's."""
        if self._target is not None:
            return self._target
        return self.target_without(None)

    def target_without(self, controller):
        """The room's target as the other members see it (for a member's own deviation)."""
        if self._target is not None:
            return self._target
        others = [m for m in self.members if m is not controller and getattr(m, "target", None) is not None]
        following = [m for m in others if not getattr(m, "deviating", False)]
        if following:
            return following[0].target
        # Every other member deviates (or there is none): the room target they last
        # followed, which is stored, so a restart does not make a hand value the room's.
        for member in others:
            if getattr(member, "room_target", None) is not None:
                return float(member.room_target)
        return others[0].target if others else None

    async def broadcast_target(self, origin, value):
        """The room's target was set (on one member's VCC entity, by SHC or in the panel):
        apply the same value to every sibling.

        A member that deviates by hand (V27) keeps its own setpoint while the room target
        stays the same - Smart Heating Control resends its schedule periodically, and an
        identical repeat must not undo a hand change. A new room target ends it.
        `_from_room=True` stops a sibling's own set_target from broadcasting
        again (which would bounce back and forth between the two devices).
        """
        previous = self.target_without(origin)
        changed = previous is None or abs(float(value) - previous) >= 0.05
        self._target = float(value)
        for member in list(self.members):
            if member is origin:
                continue
            if getattr(member, "deviating", False) and not changed:
                continue
            await member.set_target(value, _from_room=True)
