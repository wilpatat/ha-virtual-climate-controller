"""Measuring: what the room temperature really is.

The Eurom's own sensor sits in the warm air stream. While it heats, the
reading runs ahead of the room by a lead that builds up and decays with a lag
of about 22 minutes (fitted on HA history: about 2.3 / 3.5 / 5.9 °C on Low /
Medium / High). The reading is whole degrees.

LeadEstimator follows that lead and the sensor value between whole degrees
("transition estimator"): when the reading steps from n to n+1 the sensor is
at n + 0.5 at that moment; in between it moves with the lead and stays within
half a degree of the reading.

Since 0.8.1 the Eurom's reading is the truth and the lead only a small
correction, bounded to within max_lead on either side (default 1 °C, "reads
too warm" maximum): the Eurom can read a little warmer than the room (the
usual case while heating) or a little cooler (observed in practice too, e.g.
on 2026-12-08, the Eurom read 1-2 °C under an external sensor for part of an
evening), but never more than that either way - limit() clamps the lead into
[-cap, cap] after every step. LeadSafetyNet fades a positive correction out
when heating has relied on it for too long, and lets it back in after a real
off period. A step of the reading that flips back within flicker_seconds is
ignored, so the room estimate stays calm when the Eurom's sensor sits right
at a half degree.
"""
import math
from collections import deque
from dataclasses import dataclass, field

DEFAULT_LEAD = {"off": 0.0, "low": 0.0, "medium": 0.0, "high": 0.0}  # trust the Eurom reading until calibrated
DEFAULT_LAG_MINUTES = 22.0
CALIBRATION_MARGIN = 0.5  # a calibrated stage may count up to its measured lead plus this


@dataclass
class LeadEstimator:
    """Follows the heater lead and the room behind the whole-degree reading.

    State: the lead L (sensor minus room) and the room estimate with its trend.
    The lead moves towards the stage's steady lead with the lag, minus what
    the room itself rises (the sensor node warms the room too). At each step
    of the reading the sensor is known exactly (the half-degree boundary), so
    the room is known there; the room trend between such moments comes from
    two different boundaries at least 5 minutes apart.
    """

    lead_per_stage: dict = field(default_factory=lambda: dict(DEFAULT_LEAD))
    lag_minutes: float = DEFAULT_LAG_MINUTES
    max_lead: float | None = None  # the lead never counts for more than this
    stage_max: dict = field(default_factory=dict)  # calibrated stages: their own maximum
    fade: float = 1.0              # 0..1 from the safety net, scales max_lead
    flicker_seconds: float = 0.0   # a reading step must hold this long
    lead: float = 0.0
    room_estimate: float | None = None
    trend: float = 0.0  # °C per hour
    reading: float | None = None
    _since: float = 0.0
    _anchor: tuple | None = None  # (boundary, room) at the last useful step
    _pending: list | None = None  # [reading, seconds held] of a step not yet taken
    _stage: str = "off"

    def start(self, reading: float, stage: str, lead: float | None = None) -> None:
        """Start from a known lead (saved before a restart), else assume a steady state."""
        self._stage = stage
        self.lead = self._target(stage) if lead is None else max(0.0, float(lead))
        self.lead = min(self.lead, self.cap) if self.cap is not None else self.lead
        self.reading = float(reading)
        self.room_estimate = float(reading) - self.lead
        self.trend, self._since, self._anchor, self._pending = 0.0, 0.0, None, None

    def cap_for(self, stage) -> float | None:
        """What the lead may count for on this stage: the maximum (or the calibrated
        stage's own maximum when that is higher), scaled by the safety net."""
        if self.max_lead is None:
            return None
        top = max(float(self.max_lead), float(self.stage_max.get(stage, 0.0)))
        return max(0.0, top) * max(0.0, min(1.0, self.fade))

    @property
    def cap(self) -> float | None:
        """What the lead may count for now, on the stage that runs."""
        return self.cap_for(self._stage)

    def _target(self, stage) -> float:
        target = self.lead_per_stage.get(stage, 0.0)
        cap = self.cap_for(stage)
        return min(target, cap) if cap is not None else target

    def limit(self) -> None:
        """Keep the lead within [-cap, cap]; the sensor stays where it is, the room moves instead."""
        cap = self.cap
        if cap is None or self.room_estimate is None:
            return
        if self.lead > cap:
            self.room_estimate += self.lead - cap
            self.lead = cap
        elif self.lead < -cap:
            self.room_estimate += self.lead + cap
            self.lead = -cap

    def restored_lead(self, saved: dict | None, elapsed: float) -> float | None:
        """The lead saved before a restart, moved on over the time the heater kept its stage."""
        if not saved or saved.get("lead") is None or elapsed < 0 or elapsed > 6 * 3600:
            return None
        target = self.lead_per_stage.get(saved.get("stage"), 0.0)
        rate = 60.0 / self.lag_minutes
        return target + (float(saved["lead"]) - target) * math.exp(-rate * elapsed / 3600)

    def advance(self, seconds: float, stage: str) -> None:
        """Move lead and room over these seconds with the stage that ran."""
        if seconds <= 0 or self.room_estimate is None:
            return
        self._stage = stage
        hours = seconds / 3600
        rate = 60.0 / self.lag_minutes  # 1/h
        target = self._target(stage)
        rise = self.trend * hours
        self.room_estimate += rise
        self.lead = target + (self.lead - target) * math.exp(-rate * hours)
        if stage != "off":
            self.lead -= rise  # heating: the sensor node also warms with the room too
        # Off: the sensor just falls back to the room; a falling room must not grow the lead.
        # limit() below keeps the lead within [-cap, cap] either way: a small correction, never
        # more than max_lead, whichever direction the Eurom actually reads off from the room.
        self.trend *= math.exp(-hours / 2)  # forget an old trend in about two hours
        self._since += seconds
        self.limit()
        if self._pending is not None:
            self._pending[1] += seconds
            if self._pending[1] >= self.flicker_seconds:
                reading, self._pending = self._pending[0], None
                self._step(reading)
        self._clamp()

    def observe(self, reading: float) -> None:
        reading = float(reading)
        if self.room_estimate is None or self.reading is None:
            self.start(reading, "off")
            return
        if self.flicker_seconds > 0 and abs(reading - self.reading) <= 1:
            # Only a one-degree step can be flicker; a bigger jump is taken at once.
            if reading == self.reading:
                self._pending = None  # flipped back: it was flicker
            elif self._pending is None or self._pending[0] != reading:
                self._pending = [reading, 0.0]
            return
        self._pending = None
        self._step(reading)
        self._clamp()

    def _step(self, reading: float) -> None:
        if reading != self.reading:
            if abs(reading - self.reading) == 1:
                boundary = (reading + self.reading) / 2
                room = boundary - self.lead
                if self._anchor and self._anchor[0] != boundary and self._since >= 300:
                    measured = (room - self._anchor[1]) / (self._since / 3600)
                    self.trend = max(-8.0, min(8.0, 0.5 * self.trend + 0.5 * measured))
                    self._anchor, self._since = (boundary, room), 0.0
                elif self._anchor is None or self._anchor[0] != boundary:
                    self._anchor, self._since = (boundary, room), 0.0
                self.room_estimate = room
            self.reading = reading

    def _clamp(self) -> None:
        """The sensor (room + lead) is always within half a degree of the reading."""
        if self.reading is None or self.room_estimate is None:
            return
        self.limit()
        sensor = self.room_estimate + self.lead
        low, high = self.reading - 0.5, self.reading + 0.5
        if sensor < low:
            self.room_estimate += low - sensor
        elif sensor > high:
            self.room_estimate -= sensor - high

    @property
    def sensor(self) -> float | None:
        return None if self.room_estimate is None else self.room_estimate + self.lead

    @property
    def room(self) -> float | None:
        return self.room_estimate


@dataclass
class LeadSafetyNet:
    """Stops the lead correction from keeping the heater on for hours.

    Heating "relies on the correction" when the Eurom's sensor is surely at or
    above the target (reading at least target + 0.5) but the room estimate (reading minus lead) is still
    below it. Once that has added up to fade_after seconds in one heating
    run, the correction fades to nothing over fade_seconds: from then on the
    bare reading decides. A run where it was not needed slowly pays the
    count back. The correction only returns after the heater has been off for
    restore_after seconds, and then comes back over restore_seconds; a stage
    change alone does not bring it back (that would restart the loop).
    trips counts the runs in the last 24 hours in which the net acted.
    """

    fade_after: float = 90 * 60   # seconds; 0 switches the net off
    fade_seconds: float = 30 * 60
    restore_after: float = 30 * 60
    restore_seconds: float = 30 * 60
    factor: float = 1.0
    relied: float = 0.0
    off_for: float = 0.0
    tripped: bool = False
    trip_ages: list = field(default_factory=list)  # seconds since each trip

    def advance(self, seconds: float, stage: str, reading, room, target, trusted: float = 0.0) -> float:
        """trusted: the calibrated lead of this stage (measured with a room sensor).
        Heating only relies on the correction beyond that: when even the reading
        minus the calibrated lead is surely at the target."""
        if seconds <= 0:
            return self.factor
        self.trip_ages = [age + seconds for age in self.trip_ages if age + seconds < 24 * 3600]
        if stage in (None, "off"):
            self.relied, self.tripped = 0.0, False
            self.off_for += seconds
            if self.off_for > self.restore_after:
                self.factor = min(1.0, self.factor + seconds / self.restore_seconds)
            return self.factor
        self.off_for = 0.0
        # The whole-degree reading n means the sensor is at least n - 0.5: at or above the target for sure.
        relies = (None not in (reading, room, target)
                  and float(reading) - 0.5 - max(0.0, float(trusted or 0.0)) >= float(target) > float(room))
        self.relied = self.relied + seconds if relies else max(0.0, self.relied - seconds)
        if self.fade_after > 0 and self.relied >= self.fade_after:
            if not self.tripped:
                self.tripped = True
                self.trip_ages.append(0.0)
            self.factor = max(0.0, self.factor - seconds / self.fade_seconds)
        return self.factor

    def reset(self) -> None:
        """A real room sensor took over: the correction is not used, start clean."""
        self.factor, self.relied, self.off_for, self.tripped = 1.0, 0.0, 0.0, False

    @property
    def active(self) -> bool:
        return self.factor < 1.0

    @property
    def trips(self) -> int:
        return len(self.trip_ages)


LEAD_STEADY_LAGS = 3.0     # an exact (whole-degree step) sample needs this many lag times
COARSE_STEADY_LAGS = 1.0   # a coarse (plain reading, no step) sample needs this many
STAGE_GAP_LAGS = 1.0       # a stage interrupted for less than this many lag times keeps its progress
COARSE_WEIGHT = 0.3        # a coarse sample counts for less than an exact one: see below
LEAD_MIN_SAMPLES = 3       # learned lead is used from this much weight (exact-sample units)
LEAD_ALPHA = 0.2           # weight of a new exact sample once there are enough
LEAD_BOUNDS = (0.0, 15.0)  # a sample outside these is not plausible
LEARNED_STAGES = ("low", "medium", "high")
# No heater reads more than this too warm; a bigger difference means the sensor is not measuring
# the room (seen 29 Dec: 12 C learned from a sensor by a window would overheat the room later).
LEAD_MAX = {"low": 6.0, "medium": 8.0, "high": 10.0}


@dataclass
class LeadLearner:
    """Learns the steady heater lead per stage from a real room sensor.

    At each step of the whole-degree reading the Eurom's sensor is exactly at
    the half degree between the two readings, so sensor minus room is known
    there with no rounding error: an *exact* sample, taken once the stage has
    run steady for three lag times (the lead has settled) and the period is
    usable for learning.

    A stage held near its target rarely steps a whole degree at all (band and
    learned control hold the room, not push it through a degree), so exact
    samples alone would mean this almost never calibrates in practice. A
    *coarse* sample fills that gap: the heater's current whole-degree reading
    minus the room, taken directly (no step needed) once the stage has been
    steady for one lag time - close to settled, but with up to half a degree
    of rounding in either direction. One coarse sample is taken per steady
    run (not repeated every tick, which would just reinforce the same
    rounding error instead of averaging over different ones) and counts for
    less (`COARSE_WEIGHT`) than an exact sample, so it nudges the learned
    value without a single noisy reading dominating it; many coarse samples
    across different runs and room/outdoor conditions average their rounding
    out, the same way `CALIBRATION_MARGIN` already treats half a degree as
    within tolerance elsewhere.

    A stage's steady time is also not thrown away by a brief interruption:
    band/learned control often cycles a stage on and off every few minutes
    (hysteresis, a short call for heat), well under even the coarse
    threshold, if each on-period had to reach it alone. The caller (measuring
    layer) is expected to keep accumulating a stage's steady time across a
    gap shorter than `STAGE_GAP_LAGS` lag times, and only reset it on a
    longer gap or a genuine switch to a different stage - "shorter periods
    added together", as real cycling needs.

    Without a room sensor nothing is learned: the room would then be the
    reading minus the lead itself.
    """

    learned: dict = field(default_factory=dict)  # stage -> [lead, weight]
    meta: dict = field(default_factory=dict)     # stage -> {"at": iso time, "sensors": [entity ids]}
    last_reason: str | None = None

    def observe(self, stage, boundary, room, steady_seconds, lag_minutes, usable=True, why_not=None,
                exact=True) -> bool:
        needed = (LEAD_STEADY_LAGS if exact else COARSE_STEADY_LAGS) * lag_minutes * 60
        if stage not in LEARNED_STAGES:
            self.last_reason = "heater off"
        elif room is None:
            self.last_reason = "no room sensor"
        elif not usable:
            self.last_reason = why_not or "not usable"
        elif steady_seconds < needed:
            self.last_reason = "stage not steady yet"
        else:
            sample = float(boundary) - float(room)
            if not LEAD_BOUNDS[0] <= sample <= min(LEAD_BOUNDS[1], LEAD_MAX[stage]):
                self.last_reason = "implausible sample"
                return False
            weight = 1.0 if exact else COARSE_WEIGHT
            value, count = self.learned.get(stage, (None, 0.0))
            alpha = max(LEAD_ALPHA, weight / (count + weight))
            value = sample if value is None else value + alpha * (sample - value)
            self.learned[stage] = [round(value, 3), count + weight]
            self.last_reason = "learned" if exact else "learned (coarse)"
            return True
        return False

    def value(self, stage):
        """The learned lead for a stage, once there are enough samples."""
        value, count = self.learned.get(stage, (None, 0.0))
        # A tiny epsilon: many coarse samples can land just under the threshold
        # from float accumulation (e.g. 10 * 0.3 == 2.9999999999999996).
        if value is None or count < LEAD_MIN_SAMPLES - 1e-9:
            return None
        return min(value, LEAD_MAX.get(stage, value))  # also what a restored backup carries

    def samples(self, stage) -> int:
        """Weighted sample count, in exact-sample units, rounded for display."""
        return round(self.learned.get(stage, (None, 0.0))[1])

    def calibrated(self, stage) -> bool:
        """Measured with a real room sensor often enough to trust it over the maximum."""
        return self.value(stage) is not None

    def note(self, stage, at, sensors) -> None:
        self.meta[stage] = {"at": at, "sensors": list(sensors or [])}

    def reset(self) -> None:
        self.learned, self.meta, self.last_reason = {}, {}, None

    def to_dict(self) -> dict:
        out = {stage: list(v) for stage, v in self.learned.items()}
        if self.meta:
            out["_meta"] = {stage: dict(m) for stage, m in self.meta.items()}
        return out

    @classmethod
    def from_dict(cls, data) -> "LeadLearner":
        learner = cls()
        for stage, item in (data or {}).items():
            if stage in LEARNED_STAGES and isinstance(item, (list, tuple)) and len(item) == 2:
                value, count = float(item[0]), float(item[1])
                if LEAD_BOUNDS[0] <= value <= LEAD_BOUNDS[1] and count >= 0:
                    learner.learned[stage] = [value, count]
        meta = (data or {}).get("_meta") if isinstance(data, dict) else None
        for stage, item in (meta or {}).items():
            if stage in learner.learned and isinstance(item, dict):
                learner.meta[stage] = {"at": item.get("at"), "sensors": list(item.get("sensors") or [])}
        return learner


@dataclass(frozen=True)
class GroupSensor:
    entity_id: str
    include: bool = True
    weight: float = 1.0
    correction: float = 0.0


@dataclass(frozen=True)
class GroupResult:
    value: float | None
    used: tuple
    skipped: tuple


def group_average(sensors, values: dict) -> GroupResult:
    """Weighted average of the included sensors that have a value, with their corrections."""
    total = weight_sum = 0.0
    used, skipped = [], []
    for s in sensors:
        value = values.get(s.entity_id)
        if not s.include or s.weight <= 0:
            skipped.append((s.entity_id, "not included"))
            continue
        if value is None:
            skipped.append((s.entity_id, "no value"))
            continue
        total += (float(value) + s.correction) * s.weight
        weight_sum += s.weight
        used.append(s.entity_id)
    if not weight_sum:
        return GroupResult(None, tuple(used), tuple(skipped))
    return GroupResult(total / weight_sum, tuple(used), tuple(skipped))


@dataclass
class HeldValue:
    """Keep the last good value for a while, then let it go."""

    max_age_seconds: float = 3 * 3600
    value: float | None = None
    source: str | None = None
    age: float = 0.0

    def update(self, value, source: str) -> None:
        if value is not None:
            self.value, self.source, self.age = float(value), source, 0.0

    def tick(self, seconds: float) -> None:
        if self.value is None:
            return
        self.age += seconds
        if self.age > self.max_age_seconds:
            self.value = self.source = None


# A room sensor that stands still while the heater works is not measuring the room.
FROZEN_SECONDS = 2 * 3600  # this long heating without any change of the sensor
FROZEN_READING_RISE = 3.0  # while the heater's own reading rose this much (C)
FROZEN_SHORTFALL = 1.0     # and the sensor says the room is this far below the target (C)
ECHO_MARGIN = 0.25         # a left-out sensor this close to VCC's own estimate is still an echo (C)
ECHO_MEMORY = 10           # ... one of the estimates of this many ticks: what passes it on can lag
FROZEN_LONG_SECONDS = 5 * 3600  # heating this long without a change is enough on its own
FROZEN_STRONG_SECONDS = 5400    # this long on Medium or High without a change is enough ...
FROZEN_STRONG_GAP = 1.0         # ... while the heater itself reads this much warmer than the sensor (C)
HEAT_GAP_SECONDS = 900     # a short stop (cycling) does not start the count again
MEMBER_DRIFT = 3.0         # in a group: the others warmed this much while one stood still (C)
IDLE_STILL_SECONDS = 6 * 3600  # not heating: a sensor unchanged this long ...
IDLE_OFF_SECONDS = 3600        # ... while the heater has been off long enough to read the room ...
IDLE_GAP = 3.0                 # ... and reads this much colder (C) is not measuring either


@dataclass
class FrozenSensorWatch:
    """Finds a dead or echoed room sensor. Measured 28 Dec: a sensor that handed VCC's own
    estimate back after a restart stayed at 15 C for five hours with the heater on High.

    Once found it stays found until the sensor shows a value of its own: one that changed and
    is not simply VCC's estimate passed on."""

    value: float | None = None
    seconds: float = 0.0
    lowest: float | None = None  # the heater's lowest reading in this stretch
    frozen: bool = False
    off_seconds: float = 0.0     # how long the heater has been off within this stretch
    still: float = 0.0           # how long the sensor has shown this value
    strong_seconds: float = 0.0  # ... of which on Medium or High
    estimates: deque = field(default_factory=lambda: deque(maxlen=ECHO_MEMORY))  # VCC's own, newest last

    def reset(self) -> None:
        self.value = self.lowest = None
        self.seconds = self.off_seconds = self.still = self.strong_seconds = 0.0
        self.frozen = False

    def state(self):
        """What a restart must remember: the value a frozen sensor stood at."""
        return {"value": self.value} if self.frozen else None

    def restore(self, state) -> None:
        if state and state.get("value") is not None:
            self.reset()
            self.value, self.frozen = float(state["value"]), True

    def ignores(self, room, estimate) -> bool:
        """Whether this sensor value is to be left out."""
        if not self.frozen or room is None:
            return False
        own = [*self.estimates, *([] if estimate is None else [estimate])]
        return room == self.value or any(abs(room - e) <= ECHO_MARGIN for e in own)

    def advance(self, seconds, heating, room, reading, target, estimate=None, strong=False) -> bool:
        """One tick. room is the sensors' own value; returns True the moment it is found frozen."""
        if estimate is not None:
            self.estimates.append(estimate)
        if self.frozen:
            if room is not None and not self.ignores(room, estimate):
                self.reset()
                self.value = room
            elif room is not None:
                self.value = room
            return False
        if room is None or room != self.value:
            self.reset()
            self.value = room
        if room is None or reading is None or target is None:
            self.seconds, self.lowest = 0.0, None
            return False
        self.still += seconds
        if not heating:
            self.off_seconds += seconds
            if self.off_seconds > HEAT_GAP_SECONDS:
                self.seconds, self.lowest = 0.0, None
                self.strong_seconds = 0.0
            # Stuck on a value that keeps the heater off: the room cools unnoticed.
            self.frozen = (self.still >= IDLE_STILL_SECONDS and self.off_seconds >= IDLE_OFF_SECONDS
                           and room - reading >= IDLE_GAP and target - reading >= FROZEN_SHORTFALL)
            return self.frozen
        self.off_seconds = 0.0
        self.lowest = reading if self.lowest is None else min(self.lowest, reading)
        self.seconds += seconds
        if strong:
            self.strong_seconds += seconds
        # A warm heater (after a restart) has nothing left to rise: hours without a change count too.
        proof = reading - self.lowest >= FROZEN_READING_RISE or self.seconds >= FROZEN_LONG_SECONDS
        # Real heat moves a real sensor within that time; a copy of VCC's own value never does (29 Dec:
        # the heater stayed on High, its own reading only 1.5 C above the copy, far from the 3 C rise).
        pushed = self.strong_seconds >= FROZEN_STRONG_SECONDS and reading - room >= FROZEN_STRONG_GAP
        self.frozen = target - room >= FROZEN_SHORTFALL and (pushed or (self.seconds >= FROZEN_SECONDS and proof))
        return self.frozen


STUCK_SECONDS = 5400       # started cold: this long on Medium or High without any change of the reading
STUCK_LONG_SECONDS = 3 * 3600  # however it started: this long is enough on its own
STUCK_COLD_SECONDS = 1800  # "started cold": off this long before (Low is not off)
STUCK_ROOM_RISE = 0.5      # a room sensor rising this much shows that heat does arrive


@dataclass
class HeaterStuckWatch:
    """A heater reading that stays the same while the heater runs on Medium or High. The safety
    stops look at that reading, so they would never act. A cold heater's own sensor rises within
    half an hour; a warm one holds its value much shorter than three hours (58 minutes at most in
    the measured data). Stays found until the reading changes or VCC is switched off and on."""

    stuck: bool = False
    value: float | None = None
    seconds: float = 0.0
    off_seconds: float = 0.0
    cold: bool = False       # this run started from a cold heater
    room_start: float | None = None

    def reset(self) -> None:
        self.stuck = self.cold = False
        self.seconds = 0.0
        self.value = None

    def state(self):
        return {"value": self.value} if self.stuck else None

    def restore(self, state) -> None:
        if state and state.get("value") is not None:
            self.reset()
            self.value, self.stuck = float(state["value"]), True

    def advance(self, seconds, stage, reading, room) -> bool:
        """One tick; returns True the moment it is found."""
        if reading is None:
            return False
        if reading != self.value:
            self.value, self.seconds, self.stuck, self.cold = reading, 0.0, False, False
        if stage == "off":
            self.off_seconds += seconds
            if self.off_seconds > HEAT_GAP_SECONDS:
                self.seconds, self.cold = 0.0, False
            return False
        was_off, self.off_seconds = self.off_seconds, 0.0
        if stage not in ("medium", "high"):
            return False
        if was_off >= STUCK_COLD_SECONDS:
            self.cold, self.seconds = True, 0.0
        if self.seconds == 0.0:
            self.room_start = room
        if self.stuck:
            return False
        self.seconds += seconds
        warmer = room is not None and self.room_start is not None and room - self.room_start >= STUCK_ROOM_RISE
        needed = STUCK_SECONDS if self.cold else STUCK_LONG_SECONDS
        self.stuck = self.seconds >= needed and not warmer
        return self.stuck


class StuckMembers:
    """In a group of room sensors: one that does not move while the others warm up. The
    average moves along with the good ones, so the group as a whole never looks frozen.

    Only what could keep a heater firing counts: the others rose during heating while this
    one stood still and says the room is below the target. An open window cools the others
    and a sensor dropping out or coming back changes who is compared, so neither counts."""

    def __init__(self):
        self.stuck = set()
        self._seen = {}  # entity -> [value, the others, their mean then, heating seconds]

    def reset(self) -> None:
        self.stuck.clear()
        self._seen.clear()

    def state(self):
        """{entity: the value it is stuck at}, or None."""
        return {e: self._seen[e][0] for e in sorted(self.stuck)} or None

    def restore(self, state) -> None:
        for entity_id, value in (state or {}).items():
            self.stuck.add(entity_id)
            self._seen[entity_id] = [value, frozenset(), None, 0.0]

    def advance(self, seconds, values: dict, heating: bool, target) -> set:
        """values: {entity: its corrected value or None}. Returns the ones newly found stuck."""
        found = set()
        for entity_id, value in values.items():
            if value is None:
                continue
            others = {other: v for other, v in values.items()
                      if other != entity_id and v is not None and other not in self.stuck}
            mean = sum(others.values()) / len(others) if others else None
            seen = self._seen.get(entity_id)
            if seen is None or value != seen[0]:
                self._seen[entity_id] = [value, frozenset(others), mean, 0.0]
                self.stuck.discard(entity_id)
                continue
            if entity_id in self.stuck:
                continue
            if frozenset(others) != seen[1] or mean is None:
                seen[1], seen[2], seen[3] = frozenset(others), mean, 0.0
                continue
            if heating:
                seen[3] += seconds
            if (target is not None and seen[3] >= FROZEN_SECONDS and mean - seen[2] >= MEMBER_DRIFT
                    and mean - value >= FROZEN_SHORTFALL and target - value >= FROZEN_SHORTFALL):
                self.stuck.add(entity_id)
                found.add(entity_id)
        return found
