"""Measuring in Home Assistant: feeds the core estimators with live states.

Room temperature, in order of preference:
1. the sensor group (weighted average of included sensors with corrections);
2. the Eurom reading minus the estimated heater lead;
3. the Eurom reading as is.
Outdoor temperature: the weather entity first, then the outdoor sensor; the
last good value is kept for at most 3 hours.

Band control still uses the Eurom reading; these values are shown on the
thermostat and in diagnostics, and feed the learning control later.
"""
from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import callback
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.util import dt as dt_util

from .const import CONF_OUTDOOR_SENSOR, CONF_OUTDOOR_WEATHER, CONF_ROOM_SENSORS, MEASURE_INTERVAL
from .core.measure import GroupSensor, HeldValue, LeadEstimator, LeadLearner, group_average
from .timers import call_later

STAGES = ("off", "low", "medium", "high")


def _number(state, attribute=None):
    if state is None or state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
        return None
    raw = state.attributes.get(attribute) if attribute else state.state
    try:
        return float(raw)
    except (TypeError, ValueError):
        return None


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
    def __init__(self, ctrl, options):
        self.ctrl, self.hass = ctrl, ctrl.hass
        self.group = parse_group(options)
        self.weather = options.get(CONF_OUTDOOR_WEATHER) or None
        self.outdoor_sensor = options.get(CONF_OUTDOOR_SENSOR) or None
        self.estimator = LeadEstimator()
        self.lead_learner = LeadLearner()
        self._steady_stage = None
        self._steady_seconds = 0.0  # how long the current stage has run
        self.outdoor = HeldValue()
        self.group_result = None
        self._unsubs = []
        self._timer = None
        self._started = False
        self.saved_lead = None
        self._last_room = None  # {"lead", "stage", "at"} from before a restart
        self._last_tick = None

    # --- lifecycle -------------------------------------------------------
    def start(self):
        watched = [s.entity_id for s in self.group] + [e for e in (self.weather, self.outdoor_sensor) if e]
        if watched:
            self._unsubs.append(async_track_state_change_event(self.hass, watched, self._inputs_changed))
        self._refresh_inputs()
        self._last_tick = dt_util.utcnow()
        self._schedule()

    def stop(self):
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()
        if self._timer:
            self._timer()
            self._timer = None

    def _schedule(self):
        self._timer = call_later(self.hass, MEASURE_INTERVAL, self._tick)

    @callback
    def _tick(self, _now):
        self._timer = None
        now = dt_util.utcnow()
        seconds = (now - self._last_tick).total_seconds() if self._last_tick else MEASURE_INTERVAL
        self._last_tick = now
        self.estimator.advance(seconds, self.stage)
        self._track_stage(seconds)
        self.outdoor.tick(seconds)
        self._refresh_inputs()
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
        stage = self.stage
        if stage != self._steady_stage:
            self._steady_stage, self._steady_seconds = stage, 0.0
        else:
            self._steady_seconds += seconds

    def heater_reading(self, reading):
        """Called by the controller on every Eurom state change."""
        if reading is None:
            return
        if not self._started:
            self.estimator.start(reading, self.stage, self._restored_lead())
            self._started = True
            return
        previous = self.estimator.reading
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
        if self.lead_learner.observe(self.stage, boundary, room, self._steady_seconds,
                                     self.estimator.lag_minutes, usable, why):
            self.ctrl.apply_tuning()

    @property
    def lead_learned(self):
        """Per stage: the setting, what was learned, and what is used."""
        v = self.ctrl.values
        out = {}
        for stage in ("low", "medium", "high"):
            learned = self.lead_learner.value(stage)
            raw = self.lead_learner.learned.get(stage, (None, 0))
            out[stage] = {"setting": v.get(f"lead_{stage}"), "learned": raw[0], "samples": raw[1],
                          "used": learned if learned is not None else v.get(f"lead_{stage}")}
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
        if self.group:
            values = {s.entity_id: _number(self.hass.states.get(s.entity_id)) for s in self.group}
            self.group_result = group_average(self.group, values)

    def _refresh_inputs(self):
        self._refresh_group()
        weather = _number(self.hass.states.get(self.weather), "temperature") if self.weather else None
        sensor = _number(self.hass.states.get(self.outdoor_sensor)) if self.outdoor_sensor else None
        if weather is not None:
            self.outdoor.update(weather, self.weather)
        elif sensor is not None:
            self.outdoor.update(sensor, self.outdoor_sensor)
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
