"""Measuring in Home Assistant: feeds the core estimators with live states.

Room temperature, in order of preference:
1. the sensor group (weighted average of included sensors with corrections);
2. the Eurom reading minus the estimated heater lead;
3. the Eurom reading as is.
Outdoor temperature: the weather entity first, then the outdoor sensor; the
last good value is kept for at most 3 hours.

Without a room sensor the Eurom reading is the truth: the lead is only a
small correction (lead_cap), a safety net fades it out when heating relies on
it for too long (lead_fade_after), and a flicker of the whole-degree reading
is ignored. A room sensor that does not move through hours of heating is left
out the same way as one without a value. measurement.warnings lists what the user should know (room sensor
unavailable, a sensor shared with another VCC heater, the safety net acting
often); they are also raised as Repairs issues.
"""
from dataclasses import replace

from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import callback
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.util import dt as dt_util

from .const import (BACKEND_STAGE, CONF_ROOM_SENSORS, DOMAIN, FLICKER_SECONDS, IDLE_SETPOINT_GAP,
                    MEASURE_INTERVAL, SENSOR_GRACE_SECONDS)
from .core.measure import (COARSE_STEADY_LAGS, LEARNED_STAGES, LEAD_MAX, STAGE_GAP_LAGS, FrozenSensorWatch, HeaterStuckWatch, StuckMembers, GroupSensor,
                           HeldValue, LeadEstimator, LeadLearner, LeadSafetyNet, group_average)
from .core.weather import valid_wind_ms, wind_to_ms, wind_adjusted_outdoor
from .sensor_check import clear_issues, sensor_used_elsewhere, sync_issues
from .timers import call_later

STAGES = ("off", "low", "medium", "high")
SAFETY_NET_WARN_TRIPS = 3  # the safety net acting this often in 24 hours asks for a room sensor
ROOM_RANGE, OUTDOOR_RANGE = (-30.0, 45.0), (-50.0, 60.0)  # outside these a sensor reports an error, not a temperature


def _number(state, attribute=None):
    if state is None or state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
        return None
    raw = state.attributes.get(attribute) if attribute else state.state
    try:
        return float(raw)
    except (TypeError, ValueError):
        return None


def _temperature(state, limits, attribute=None):
    """_number, leaving out what cannot be a temperature (85 or -127 from a broken sensor)."""
    value = _number(state, attribute)
    unit = None if state is None else state.attributes.get("temperature_unit" if attribute else "unit_of_measurement")
    if value is None or unit == "°F":
        return value
    return value if limits[0] <= value <= limits[1] else None


def parse_group(options) -> tuple:
    group = []
    for item in options.get(CONF_ROOM_SENSORS, []) or []:
        group.append(GroupSensor(
            entity_id=item["entity_id"],
            include=bool(item.get("include", True)),
            weight=float(item.get("weight", 1.0)),
            correction=float(item.get("correction", 0.0)),
        ))
    return tuple(group)


class Measurement:
    def __init__(self, ctrl):
        self.ctrl, self.hass = ctrl, ctrl.hass
        # The room's sensors (one of its room settings, room_settings.py): read at start and
        # again by refresh_group() whenever the room changes them.
        self.group = ()
        self._group_unsub = None
        self._running = False
        self.estimator = LeadEstimator(flicker_seconds=FLICKER_SECONDS)
        self.safety = LeadSafetyNet()
        self.lead_learner = LeadLearner()
        self._raw = None  # last Eurom reading as reported
        self._unavailable_for = 0.0  # how long all included room sensors had no value
        self.frozen = FrozenSensorWatch()
        self._sensor_value = None  # what the room sensors say, also when VCC ignores a frozen one
        self.stuck_members = StuckMembers()
        self.heater_stuck = HeaterStuckWatch()
        self._seen_at_tick = (None, False)  # room and stuck reading when the tick last asked for a decision
        self._restore = None  # sensor guards from before a restart, waiting for their sensors
        self._saved_guards = None
        self._lead_before = None  # what was learned before the current stretch of heating
        self._room_before = None  # ... and by the room's learner
        self.shared = {}  # room sensors another VCC heater uses too
        self._issues = set()
        self._stage_progress = {}  # learned stage -> [accumulated steady seconds, seconds since last active]
        self._coarse_sampled_at = {}  # learned stage -> accumulated seconds at its last coarse sample
        self.outdoor = HeldValue()
        self.wind = HeldValue()  # m/s, from the weather entity; the same hold rule as outdoor
        self.group_result = None
        self._unsubs = []
        self._timer = None
        self._started = False
        self.saved_lead = None
        self._last_room = None  # {"lead", "stage", "at"} from before a restart
        self._last_tick = None

    @property
    def _house(self):
        return self.hass.data.get(f"{DOMAIN}_house")

    # The outdoor temperature always comes from the house (bouwplan V20, the owner
    # 2026-12-23: "elke ruimte moet de temperatuurbron van huis nemen"). A device's own
    # outdoor source is gone; house.adopt_device_outdoor moves an old one over once.
    @property
    def weather(self):
        house = self._house
        return house.outdoor_weather if house else None

    @property
    def outdoor_sensor(self):
        house = self._house
        return house.outdoor_sensor if house else None

    # --- what a restart must not forget ----------------------------------
    # A heater that was stopped, or a sensor that was left out, stays so after a restart:
    # without this it runs again for the hours it takes to notice it a second time.
    def _sensor_ids(self):
        return sorted(s.entity_id for s in self.group)

    def guard_state(self):
        state = {}
        heater = self.heater_stuck.state()
        if heater:
            state["heater"] = heater
        frozen, members = self.frozen.state(), self.stuck_members.state()
        if frozen or members:
            state.update(sensors=self._sensor_ids(), frozen=frozen, members=members)
        elif self._restore:  # not applied yet (a device joins its room after its start)
            state.update(self._restore)
        return state or None

    def restore_guards(self, saved):
        if not isinstance(saved, dict):
            return
        self.heater_stuck.restore(saved.get("heater"))
        if saved.get("sensors"):
            self._restore = {key: saved.get(key) for key in ("sensors", "frozen", "members")}
        self._saved_guards = saved

    def _apply_restore(self):
        """Only to the same sensors: after another choice of sensors everything starts afresh."""
        pending = self._restore
        if pending is None or not self.group:
            return  # no sensors yet: the device has not joined its room
        self._restore = None
        if self._sensor_ids() != pending["sensors"]:
            return
        self.frozen.restore(pending["frozen"])
        self.stuck_members.restore(pending["members"])

    def _save_guards(self):
        state = self.guard_state()
        if state != self._saved_guards:
            self._saved_guards = state
            self.hass.async_create_task(self.ctrl.save())

    # --- lifecycle -------------------------------------------------------
    def start(self):
        self.group = parse_group(self.ctrl.room_settings)
        self._apply_restore()
        outdoor = [e for e in (self.weather, self.outdoor_sensor) if e]
        if outdoor:
            self._unsubs.append(async_track_state_change_event(self.hass, outdoor, self._inputs_changed))
        self._running = True
        self._watch_group()
        self._refresh_inputs()
        self._apply_settings()
        self.shared = sensor_used_elsewhere(self.hass, self.ctrl.entry.entry_id, [s.entity_id for s in self.group])
        self._last_tick = dt_util.utcnow()
        self._sync_issues()
        self._schedule()

    def stop(self, remove=False):
        self._running = False
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()
        if self._group_unsub:
            self._group_unsub()
            self._group_unsub = None
        if self._timer:
            self._timer()
            self._timer = None
        if remove:
            clear_issues(self.hass, self.ctrl.entry)

    def _watch_group(self):
        if self._group_unsub:
            self._group_unsub()
            self._group_unsub = None
        if self.group:
            self._group_unsub = async_track_state_change_event(
                self.hass, [s.entity_id for s in self.group], self._inputs_changed)

    def refresh_group(self):
        """The room's sensors changed (room_settings.py): measure with the new list at once,
        without reloading the device."""
        group = parse_group(self.ctrl.room_settings)
        if group == self.group:
            return
        self.group = group
        self.group_result = None
        self._unavailable_for = 0.0
        self.frozen.reset()
        self.stuck_members.reset()
        self._apply_restore()
        if not self._running:
            return
        self._watch_group()
        self.shared = sensor_used_elsewhere(self.hass, self.ctrl.entry.entry_id, [s.entity_id for s in self.group])
        self._sync_issues()
        self._inputs_changed(None)

    def _schedule(self):
        self._timer = call_later(self.hass, MEASURE_INTERVAL, self._tick)

    @callback
    def _tick(self, _now):
        self._timer = None
        now = dt_util.utcnow()
        seconds = (now - self._last_tick).total_seconds() if self._last_tick else MEASURE_INTERVAL
        seconds = max(0.0, min(seconds, 10 * MEASURE_INTERVAL))  # a clock jump is not hours of heating
        self._last_tick = now
        self._apply_settings()
        self.estimator.advance(seconds, self.stage)
        self._track_stage(seconds)
        self._maybe_learn_lead_coarse()
        self.outdoor.tick(seconds)
        self.wind.tick(seconds)
        self._refresh_inputs()
        self._watch_frozen(seconds)
        self._watch_heater(seconds)
        self._save_guards()
        self._guard(seconds)
        # Only a change that matters: every small step of the estimate would make the heater switch more.
        room, stuck = self.room_temperature, self.heater_stuck.stuck
        seen, was_stuck = self._seen_at_tick
        if stuck != was_stuck or (self.stage == "off" and room is not None and (seen is None or abs(room - seen) >= 0.3)):
            self._seen_at_tick = (room, stuck)
            self.ctrl.room_changed()
        self.ctrl.learn_tick(seconds)
        self.ctrl.notify()
        self._schedule()

    @callback
    def _inputs_changed(self, _event):
        self._refresh_inputs()
        self.ctrl.notify()
        room = self.room_temperature
        if room != self._last_room:
            self._last_room = room
            self.ctrl.room_changed()

    # --- inputs ----------------------------------------------------------
    @property
    def stage(self):
        power = self.ctrl.actual_power
        return power if power in STAGES else "off"

    def _track_stage(self, seconds=0.0):
        """Accumulate each learned stage's steady time, tolerating a brief interruption
        (band/learned control cycling a stage on and off well under even the coarse
        threshold) so shorter periods add up towards a sample instead of each starting
        from zero - a longer gap, or a genuine switch away from the stage, still resets it."""
        stage = self.stage
        lag_seconds = self.estimator.lag_minutes * 60
        for s in LEARNED_STAGES:
            if s == stage:
                progress = self._stage_progress.setdefault(s, [0.0, 0.0])
                progress[0] += seconds
                progress[1] = 0.0
            elif s in self._stage_progress:
                progress = self._stage_progress[s]
                progress[1] += seconds
                if progress[1] > STAGE_GAP_LAGS * lag_seconds:
                    del self._stage_progress[s]
                    self._coarse_sampled_at.pop(s, None)

    def _stage_steady_seconds(self, stage):
        return self._stage_progress.get(stage, [0.0, 0.0])[0]

    def _maybe_learn_lead_coarse(self):
        """Once a stage has accumulated enough steady time, learn one coarse sample from
        the plain current reading - for a stage that rarely steps a whole degree at all
        (held near its target), this is the only way it ever calibrates in practice."""
        if self.stage not in LEARNED_STAGES:
            self.lead_learner.last_reason = "heater off"
            return
        if self.estimator.reading is None:
            return
        steady_seconds = self._stage_steady_seconds(self.stage)
        since_last_coarse = steady_seconds - self._coarse_sampled_at.get(self.stage, 0.0)
        if since_last_coarse < COARSE_STEADY_LAGS * self.estimator.lag_minutes * 60:
            # not yet eligible for a (further) sample: keep the displayed reason live rather
            # than stuck on whatever it last was (e.g. a disturbance that has since cleared)
            self.lead_learner.last_reason = "stage not steady yet"
            return
        self._refresh_group()
        room = self.group_result.value if self.group_result else None
        usable, why = self.ctrl.learning_usable
        if usable and getattr(self.ctrl.learner, "_disturbed_for", 0) > 0:
            usable, why = False, "other heat source"
        if self.lead_learner.observe(self.stage, self.estimator.reading, room, since_last_coarse,
                                     self.estimator.lag_minutes, usable, why, exact=False):
            self._coarse_sampled_at[self.stage] = steady_seconds  # next sample needs fresh steady time
            used = self.group_result.used if self.group_result else []
            self.lead_learner.note(self.stage, dt_util.utcnow().isoformat(), used)
            self.ctrl.apply_tuning()

    def _apply_settings(self):
        v = self.ctrl.values
        self.estimator.max_lead = float(v.get("lead_cap", 1.0))
        self.safety.fade_after = float(v.get("lead_fade_after", 90.0)) * 60

    def _guard(self, seconds):
        """Safety net for the lead correction, and the room sensors' availability."""
        if self.group_result and self.group_result.value is not None:
            self.safety.reset()  # a real sensor measures the room: no correction in use
            self._unavailable_for = 0.0
        else:
            target = self.ctrl.target if self.ctrl.heating_permitted else None
            trusted = self.lead_learner.value(self.stage) or 0.0  # a calibrated stage is trusted
            self.safety.advance(seconds, self.stage, self.estimator.reading, self.estimator.room, target, trusted)
            left_out = self.frozen.frozen and self._sensor_value is not None
            if not left_out and any(s.include and s.weight > 0 for s in self.group):
                self._unavailable_for += seconds
        self.estimator.fade = self.safety.factor
        self.estimator.limit()
        self.shared = sensor_used_elsewhere(self.hass, self.ctrl.entry.entry_id, [s.entity_id for s in self.group])
        self._sync_issues()

    @property
    def warnings(self) -> list:
        """What the user should know about the measurement, as {code, ...} for the page and Repairs."""
        out = []
        if self._unavailable_for >= SENSOR_GRACE_SECONDS:
            sensors = [s.entity_id for s in self.group if s.include and s.weight > 0]
            out.append({"code": "room_sensor_unavailable", "entity_id": sensors[0], "sensors": sensors,
                        "minutes": round(self._unavailable_for / 60)})
        if self.frozen.frozen and self._sensor_value is not None:
            sensors = [s.entity_id for s in self.group if s.include and s.weight > 0]
            out.append({"code": "room_sensor_frozen", "entity_id": sensors[0], "sensors": sensors,
                        "value": self.frozen.value})
        elif self.stuck_members.stuck:
            sensors = sorted(self.stuck_members.stuck)
            out.append({"code": "room_sensor_frozen", "entity_id": sensors[0], "sensors": sensors,
                        "value": _number(self.hass.states.get(sensors[0])), "group": True})
        if self.heater_stuck.stuck:
            out.append({"code": "heater_reading_stuck", "value": self.heater_stuck.value})
        # Above this VCC no longer counts what it learned: say so instead of cutting it off silently.
        for stage, maximum in LEAD_MAX.items():
            value, count = self.lead_learner.learned.get(stage, (None, 0.0))
            if value is not None and value > maximum and self.lead_learner.value(stage) is not None:
                out.append({"code": "learned_reads_too_warm", "stage": stage.capitalize(), "learned": value,
                            "maximum": maximum})
        if self.shared:
            out.append({"code": "sensor_shared", "entity_id": sorted(self.shared)[0], "sensors": sorted(self.shared),
                        "heaters": sorted(set(self.shared.values()))})
        if self.safety.trips >= SAFETY_NET_WARN_TRIPS:
            out.append({"code": "reads_too_warm_often", "trips": self.safety.trips})
        # A calibrated stage counts with its measured lead (plus a margin), so no
        # warning for a learned lead above the maximum any more.
        if self.safety.active:
            out.append({"code": "safety_net_active", "factor": round(self.safety.factor, 2)})
        return out

    def _sync_issues(self):
        self._issues = sync_issues(self.hass, self.ctrl.entry, self.warnings, self._issues)

    def heater_reading(self, reading):
        """Called by the controller on every Eurom state change."""
        if reading is None:
            return
        if not self._started:
            self._apply_settings()
            self.estimator.start(reading, self.stage, self._restored_lead())
            self._started = True
            self._raw = float(reading)
            return
        previous, self._raw = self._raw, float(reading)
        self.estimator.observe(reading)
        if previous is not None and abs(float(reading) - previous) == 1:
            self._learn_lead((float(reading) + previous) / 2)

    def _learn_lead(self, boundary):
        """A step of the reading: the Eurom's sensor is at the boundary; learn the lead from a room sensor."""
        self._track_stage()
        self._refresh_group()
        room = self.group_result.value if self.group_result else None
        usable, why = self.ctrl.learning_usable
        if usable and getattr(self.ctrl.learner, "_disturbed_for", 0) > 0:
            usable, why = False, "other heat source"
        if self.lead_learner.observe(self.stage, boundary, room, self._stage_steady_seconds(self.stage),
                                     self.estimator.lag_minutes, usable, why):
            used = self.group_result.used if self.group_result else []
            self.lead_learner.note(self.stage, dt_util.utcnow().isoformat(), used)
            self.ctrl.apply_tuning()

    @property
    def lead_learned(self):
        """Per stage: the setting, what was learned, and what is used."""
        v = self.ctrl.values
        out = {}
        for stage in ("low", "medium", "high"):
            learned = self.lead_learner.value(stage)
            raw = self.lead_learner.learned.get(stage, (None, 0))
            meta = self.lead_learner.meta.get(stage, {})
            out[stage] = {"setting": v.get(f"lead_{stage}"), "learned": raw[0],
                          "samples": self.lead_learner.samples(stage),
                          "used": learned if learned is not None else v.get(f"lead_{stage}"),
                          "calibrated": learned is not None, "at": meta.get("at"), "sensors": meta.get("sensors", []),
                          "maximum": self.estimator.cap_for(stage) if self.estimator.max_lead is not None else None}
        return out

    @property
    def lead_reason(self):
        return self.lead_learner.last_reason

    def _restored_lead(self):
        saved, self.saved_lead = self.saved_lead, None
        if not saved or not saved.get("at"):
            return None
        at = dt_util.parse_datetime(saved["at"])
        if at is None:
            return None
        return self.estimator.restored_lead(saved, (dt_util.utcnow() - at).total_seconds())

    def lead_snapshot(self):
        if not self._started:
            return None
        return {"lead": self.estimator.lead, "stage": self.stage, "at": dt_util.utcnow().isoformat()}

    def _refresh_group(self):
        if not self.group:
            self.group_result = None
        else:
            values = self._member_values()
            values.update(dict.fromkeys(self.stuck_members.stuck))
            self.group_result = group_average(self.group, values)
        self._sensor_value = self.group_result.value if self.group_result else None
        if self.frozen.ignores(self._sensor_value, self._estimate):
            # Ignored like a sensor without a value: the heater's own reading takes over.
            self.group_result = replace(self.group_result, value=None, used=())

    def _member_values(self):
        return {s.entity_id: _temperature(self.hass.states.get(s.entity_id), ROOM_RANGE) for s in self.group}

    @property
    def _estimate(self):
        return self.estimator.room if self._started else None

    def forget_snapshot(self, lead=False, room=False):
        """A reset by the user must not be undone by taking learning back."""
        if lead:
            self._lead_before = None
        if room:
            self._room_before = None

    def _watch_frozen(self, seconds):
        """A sensor that stands still through hours of heating is left out, and what was learned
        from it in those hours is taken back. So is one sensor of a group that does not move
        while the others do."""
        raw = self._member_values()
        counted = {s.entity_id: None if raw.get(s.entity_id) is None else raw[s.entity_id] + s.correction
                   for s in self.group if s.include and s.weight > 0}
        target = self.ctrl.target if self.ctrl.heating_permitted else None
        if len(counted) > 1 and self.stuck_members.advance(seconds, counted, self.stage != "off", target):
            self.ctrl.log(f"Room sensor {', '.join(sorted(self.stuck_members.stuck))} does not move while the "
                          "others do; left out", error=True)
            self._refresh_group()
        room_learner = self.ctrl.learner
        if self.frozen.seconds == 0.0:
            self._lead_before = ({k: list(v) for k, v in self.lead_learner.learned.items()},
                                 {k: dict(v) for k, v in self.lead_learner.meta.items()})
            self._room_before = (room_learner, {k: list(v) for k, v in room_learner.sums.items()},
                                 room_learner.samples, dict(room_learner._since), room_learner.taken_back)
        found = self.frozen.advance(seconds, self.stage != "off", self._sensor_value,
                                    self.estimator.reading, target, self._estimate)
        if not found:
            return
        if self._lead_before is not None:
            self.lead_learner.learned, self.lead_learner.meta = self._lead_before
            self.ctrl.apply_tuning()
        # Heaters in one room share the learner: once another one took back, this one's picture
        # is older than that and would put the bad samples back.
        before = self._room_before
        if before is not None and before[0] is room_learner and before[4] == room_learner.taken_back:
            _, room_learner.sums, room_learner.samples, room_learner._since, _ = before
            room_learner.taken_back += 1
        self.ctrl.advisor.slow = 0.0  # wound up on a temperature that was not real
        self.hass.async_create_task(self.ctrl.save_learning())
        self.ctrl.log(f"Room sensor stays at {self.frozen.value} C; VCC uses the heater reading",
                      error=True)
        self._refresh_group()

    def _watch_heater(self, seconds):
        """Stop a heater whose own reading does not move while it runs."""
        if self.ctrl.backend_kind != BACKEND_STAGE or not self.ctrl.power_control_enabled:
            return
        if not self.ctrl.heating_permitted:
            self.heater_stuck.reset()  # switching VCC off and on starts afresh
        physical = self.ctrl.physical
        setpoint = None if physical is None else _number(physical, "temperature")
        gap = IDLE_SETPOINT_GAP.get(self.hass.config.units.temperature_unit, 5.0)
        idle = setpoint is not None and self._raw is not None and self._raw - setpoint >= gap
        if self.heater_stuck.advance(seconds, self.stage, self._raw, self._sensor_value, idle):
            self.ctrl.log(f"Heater reading does not move at {self._raw} C while heating; heater stopped", error=True)
            self.ctrl.room_changed()

    def _refresh_inputs(self):
        self._refresh_group()
        weather = _temperature(self.hass.states.get(self.weather), OUTDOOR_RANGE, "temperature") if self.weather else None
        sensor = _temperature(self.hass.states.get(self.outdoor_sensor), OUTDOOR_RANGE) if self.outdoor_sensor else None
        if weather is not None:
            self.outdoor.update(weather, self.weather)
        elif sensor is not None:
            self.outdoor.update(sensor, self.outdoor_sensor)
        # Wind comes with the weather entity only, in that entity's unit (km/h unless it says otherwise).
        if self.weather:
            state = self.hass.states.get(self.weather)
            speed = _number(state, "wind_speed")
            wind = valid_wind_ms(wind_to_ms(speed, state.attributes.get("wind_speed_unit"))) if speed is not None else None
            self.wind.update(wind, self.weather)
        # Neither: the last good value is held until it is 3 hours old.

    # --- outputs ---------------------------------------------------------
    @property
    def room_temperature(self):
        self._refresh_group()  # always the sensors' current state
        if self.group_result and self.group_result.value is not None:
            return self.group_result.value
        if self._started and self.estimator.room is not None:
            return self.estimator.room
        return self.ctrl.current

    @property
    def room_source(self):
        self._refresh_group()
        if self.group_result and self.group_result.value is not None:
            return "sensor_group"
        if self._started and self.estimator.room is not None:
            return "heater_minus_lead"
        return "heater_reading" if self.ctrl.current is not None else "none"

    @property
    def lead(self):
        return self.estimator.lead if self._started else None

    @property
    def outdoor_temperature(self):
        return self.outdoor.value

    @property
    def outdoor_effective(self):
        """Outdoor temperature as the learning and forecast see it: lower when it is windy."""
        return wind_adjusted_outdoor(self.outdoor.value, self.wind.value)
