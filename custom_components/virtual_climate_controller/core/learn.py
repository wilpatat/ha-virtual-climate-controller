"""Learning control: learned advice, mixing and blocks between two stages.

Everything is in percent of full power until the very end.

Learned advice = base power + correction for the shortfall + slow correction
  base power: what holds the target at this outdoor temperature. VCC learns a
    loss factor q (percent per °C between room and outdoor) from steady
    periods, per outdoor band of 2 °C, with a half-life of 7 days *of that
    band's own time since it was last measured* - a band nothing was learned
    for in a while (a mild spell, say) does not fade just because other
    bands keep being measured; it only decays, from whenever it was last
    touched, once a new sample for that same band arrives.
  correction: Kp percent per °C of shortfall (target minus room).
  slow correction: an integrator that removes a small lasting error.

Mixing: requested = (1 - I) * band advice + I * learned advice, with I the
intervention factor (0..1). "Off stays off": when band control says off, the
heater stays off below I = 0.5; from 0.5 the learned share continues until
the room is 0.3 °C above target.

Blocks: the requested percent becomes a plan of two adjacent stages within a
block (default 30 minutes), with a minimum time per stage; what does not fit
is carried over to the next block.
"""
from collections import deque
from dataclasses import dataclass, field
import math

from .band import STAGE_PERCENT

KP = 30.0                 # percent per °C of shortfall
KI = 10.0                 # percent per °C per hour (slow correction)
I_LIMIT = 20.0            # slow correction stays within ±20 percent
I_LEAK_HOURS = 6.0        # and drifts back to zero without error
PRIOR_Q = 4.0             # percent per °C: Low (40 %) holds 18 °C at 8 °C outside
PRIOR_WEIGHT = 0.5
HALF_LIFE_HOURS = 7 * 24
WINDOW_SECONDS = 30 * 60
STEADY_TREND = 0.2        # °C per hour
DISTURBANCE_RISE = 0.3    # °C per hour while the heater is off
DISTURBANCE_HOLD = 3600   # seconds a disturbance keeps learning paused
AFTER_OFF_GRACE = 3600    # seconds after switching off in which a rise is not a disturbance
NO_OUTDOOR = "none"
OVER_TARGET_MARGIN = 0.3  # °C above target where the learned share stops
# Once stopped, it resumes only below target + this. Without the gap a room at the margin
# switched the heater every few seconds: 0.01 °C took the request from 0 to above Low and
# back, and each jump to another pair of stands starts a new block, without its minimum time.
OVER_TARGET_RELEASE = 0.1
# A steady window with the room this far above its target says nothing about the heat
# needed to *hold* that target: the heater is off and the room sits warm on heat from
# elsewhere (neighbours, other rooms). Real exports from 2026-12 showed every such window
# at a frost target of 7 °C learning q = 0, which pulled the learned base power far below
# the q measured near target (Woonkamer 1.0 vs 1.5, a hall at 0.0 in every band) and left
# rooms settling under their target once heated again.
ABOVE_TARGET_LEARN_MARGIN = 1.0
# Stored with the learned data once the one-time clean-up of zero-only bands has run (see
# Learner._drop_zero_bands).
ZERO_BANDS_CLEANED = "zero_bands_cleaned"
FORECAST_TAU_HOURS = 10.0  # room time constant for the rough forecast
FORECAST_MINUTES = 60
FORECAST_STEP = 5


def outdoor_band(outdoor):
    if outdoor is None:
        return NO_OUTDOOR
    return str(int(math.floor(outdoor / 2.0) * 2))


@dataclass
class Learner:
    """Learns the loss factor q from steady periods."""

    sums: dict = field(default_factory=dict)        # band -> [weight, weighted q]
    samples: int = 0
    skipped: dict = field(default_factory=dict)     # reason -> count
    _window: deque = field(default_factory=deque)   # (seconds, power, room)
    _window_seconds: float = 0.0
    _disturbed_for: float = 0.0
    _off_for: float = 0.0
    _last_room: float | None = None
    _since: dict = field(default_factory=dict)      # band -> seconds since its own last sample
    last_reason: str = "starting"
    taken_back: int = 0                             # times what a bad sensor taught was undone

    # -- persistence ----------------------------------------------------
    def to_dict(self):
        return {"sums": self.sums, "samples": self.samples, "since": self._since,
                ZERO_BANDS_CLEANED: True}

    @classmethod
    def from_dict(cls, data):
        learner = cls()
        if data:
            learner.sums = {k: list(v) for k, v in (data.get("sums") or {}).items()}
            learner.samples = int(data.get("samples", 0))
            learner._since = {k: float(v) for k, v in (data.get("since") or {}).items()}
            if not data.get(ZERO_BANDS_CLEANED):
                learner._drop_zero_bands()
        return learner

    def _drop_zero_bands(self):
        """Once, for data learned before ABOVE_TARGET_LEARN_MARGIN existed: a band that holds
        nothing but q = 0 came from hours on a low (frost) target with the heater off while the
        room stayed warm on heat from elsewhere. It says nothing about the heat the room needs
        at a real target, so it goes, and that band starts from the prior again. Zeros learned
        after this (room near its target, heater able to stay off) are real and are kept."""
        for band in [k for k, (weight, weighted) in self.sums.items() if weight > 0 and weighted == 0]:
            del self.sums[band]
            self._since.pop(band, None)

    def reset(self):
        self.sums.clear()
        self.samples = 0
        self.skipped.clear()
        self._window.clear()
        self._window_seconds = 0.0
        self._since.clear()

    # -- learning -------------------------------------------------------
    def _skip(self, reason):
        self.skipped[reason] = self.skipped.get(reason, 0) + 1
        self.last_reason = reason
        self._window.clear()
        self._window_seconds = 0.0

    def observe(self, seconds, *, power, room, outdoor, usable, why_not=None, target=None):
        """Feed one interval: the power that ran (percent) and the room temperature."""
        if seconds <= 0 or room is None:
            return
        # Every band ages by real time, whether or not this interval was its own -
        # only a new sample for a band decays (and resets) that band's own weight.
        for key in self.sums:
            self._since[key] = self._since.get(key, 0.0) + seconds
        # Warming without the heater means another heat source (central heating).
        # Not in the first hour after switching off: the room estimate still
        # settles then (the Eurom sensor cools down, heat comes out of the heater).
        self._off_for = self._off_for + seconds if power == 0 else 0.0
        if self._last_room is not None and power == 0 and self._off_for > AFTER_OFF_GRACE:
            rise = (room - self._last_room) / (seconds / 3600)
            if rise > DISTURBANCE_RISE:
                self._disturbed_for = DISTURBANCE_HOLD
        self._last_room = room
        if self._disturbed_for > 0:
            self._disturbed_for -= seconds
            self._skip("other heat source")
            return
        if not usable:
            self._skip(why_not or "not usable")
            return
        if outdoor is not None and room - outdoor < 3:
            self._skip("too warm outside")
            return
        self._window.append((seconds, power, room))
        self._window_seconds += seconds
        if self._window_seconds < WINDOW_SECONDS:
            self.last_reason = "collecting"
            return
        total = self._window_seconds
        mean_power = sum(s * p for s, p, _ in self._window) / total
        mean_room = sum(s * r for s, _, r in self._window) / total
        trend = (self._window[-1][2] - self._window[0][2]) / (total / 3600)
        self._window.clear()
        self._window_seconds = 0.0
        if abs(trend) > STEADY_TREND:
            self._skip("room not steady")
            return
        if target is not None and mean_room > target + ABOVE_TARGET_LEARN_MARGIN:
            self._skip("room above target")
            return
        if outdoor is None:
            q, band = mean_power, NO_OUTDOOR  # base power itself, without outdoor
        else:
            q, band = mean_power / max(1.0, mean_room - outdoor), outdoor_band(outdoor)
        pair = self.sums.setdefault(band, [0.0, 0.0])
        factor = 0.5 ** (self._since.get(band, 0.0) / 3600 / HALF_LIFE_HOURS)
        pair[0] *= factor
        pair[1] *= factor
        pair[0] += 1.0
        pair[1] += q
        self._since[band] = 0.0
        self.samples += 1
        self.last_reason = "learned"

    # -- use --------------------------------------------------------------
    def base_power(self, target, outdoor):
        """Percent that holds the target at this outdoor temperature."""
        if outdoor is None:
            pair = self.sums.get(NO_OUTDOOR)
            if pair and pair[0] > 0:
                w = pair[0]
                return (pair[1] + PRIOR_WEIGHT * 40.0) / (w + PRIOR_WEIGHT), "learned without outdoor"
            return 40.0, "default (Low)"
        band = outdoor_band(outdoor)
        pair = self.sums.get(band)
        if not pair or pair[0] < 0.5:
            near = [p for k, p in self.sums.items() if k != NO_OUTDOOR and p[0] > 0]
            pair = [sum(p[0] for p in near), sum(p[1] for p in near)] if near else None
            source = "learned, other outdoor bands" if near else "default"
        else:
            source = f"learned, outdoor band {band} °C"
        w, wq = (pair if pair else (0.0, 0.0))
        q = (wq + PRIOR_WEIGHT * PRIOR_Q) / (w + PRIOR_WEIGHT)
        return max(0.0, min(100.0, q * (target - outdoor))), source

    def weight(self, outdoor):
        pair = self.sums.get(outdoor_band(outdoor) if outdoor is not None else NO_OUTDOOR)
        return pair[0] if pair else 0.0


@dataclass
class LearnedAdvice:
    base: float
    base_source: str
    correction: float
    slow: float
    percent: float


@dataclass
class Advisor:
    """Learned advice with its slow correction (integrator)."""

    kp: float = KP
    ki: float = KI
    slow: float = 0.0

    def advise(self, learner, target, room, outdoor):
        base, source = learner.base_power(target, outdoor)
        shortfall = target - room
        correction = self.kp * shortfall
        percent = max(0.0, min(100.0, base + correction + self.slow))
        return LearnedAdvice(base, source, correction, self.slow, percent)

    def integrate(self, seconds, shortfall, saturated):
        hours = seconds / 3600
        self.slow *= math.exp(-hours / I_LEAK_HOURS)
        if not saturated:
            self.slow = max(-I_LIMIT, min(I_LIMIT, self.slow + self.ki * shortfall * hours))


def forecast_room(room, outdoor, target, base, power, minutes=FORECAST_MINUTES,
                  step=FORECAST_STEP, tau_hours=FORECAST_TAU_HOURS):
    """Rough expected room temperature for the coming hour.

    The room moves towards outdoor + power / q with one time constant, where
    q is the loss factor implied by the base power (percent per °C). power(room)
    gives the percent the controller would ask at that room temperature.
    Returns [[minutes ahead, room], ...], one point every step minutes.
    """
    span = target - outdoor
    q = base / span if span > 1 and base > 0 else PRIOR_Q
    points, temp = [[0, round(room, 1)]], room
    for minute in range(1, minutes + 1):
        equilibrium = outdoor + power(temp) / q
        temp += (equilibrium - temp) * (1 - math.exp(-1 / (tau_hours * 60)))
        if minute % step == 0:
            points.append([minute, round(temp, 1)])
    return points


def over_target(held, shortfall):
    """Whether the room counts as above target, with a gap between stopping and resuming."""
    if shortfall <= -OVER_TARGET_MARGIN:
        return True
    if shortfall > -OVER_TARGET_RELEASE:
        return False
    return held


def mix(band_percent, learned_percent, factor, shortfall, held=False):
    """Requested percent and the reason, from band and learned advice.

    Band control decides on the Eurom reading, which runs ahead of the room,
    so it says off long before the room reaches the target. Below an
    intervention factor of 50 % that off still wins ("off stays off"). From
    50 % the learned share continues while the room is below target plus a
    small margin; above that margin the heater is off. The learned advice
    itself already drops as the room passes the target.
    """
    factor = max(0.0, min(1.0, factor))
    if band_percent <= 0:
        if factor >= 0.5 and shortfall > -OVER_TARGET_MARGIN and not held:
            return factor * learned_percent, "band says off; learned share continues near target"
        return 0.0, "band says off; off stays off"
    return (1 - factor) * band_percent + factor * learned_percent, "mixed"


PAIRS = (("off", "low"), ("low", "medium"), ("medium", "high"))


def stage_pair(percent, powers=None):
    powers = powers or STAGE_PERCENT
    for lower, upper in PAIRS:
        if percent <= powers[upper]:
            return lower, upper
    return "medium", "high"


@dataclass
class BlockPlan:
    lower: str
    upper: str
    upper_seconds: float
    lower_seconds: float
    percent: float

    def describe(self):
        parts = []
        if self.upper_seconds >= 1:
            parts.append(f"{round(self.upper_seconds / 60)} min {self.upper}")
        if self.lower_seconds >= 1:
            parts.append(f"{round(self.lower_seconds / 60)} min {self.lower}")
        return ", ".join(parts) or f"{self.lower}"


@dataclass
class Executor:
    """Turns a percent into blocks of two adjacent stages."""

    block_seconds: float = 30 * 60
    min_seconds: float = 5 * 60
    rest: float = 0.0              # upper-stage seconds carried to the next block
    plan: BlockPlan | None = None
    elapsed: float = 0.0
    powers: dict = field(default_factory=lambda: dict(STAGE_PERCENT))  # percent per stage of this heater

    def _new_plan(self, percent):
        lower, upper = stage_pair(percent, self.powers)
        lo, hi = self.powers[lower], self.powers[upper]
        share = 0.0 if hi == lo else (percent - lo) / (hi - lo)
        wanted = share * self.block_seconds + self.rest
        upper_s = wanted
        if 0 < upper_s < self.min_seconds:
            upper_s = 0.0
        elif self.block_seconds - self.min_seconds < upper_s < self.block_seconds:
            upper_s = self.block_seconds
        upper_s = max(0.0, min(self.block_seconds, upper_s))
        self.rest = wanted - upper_s
        self.rest = max(-self.block_seconds, min(self.block_seconds, self.rest))
        self.plan = BlockPlan(lower, upper, upper_s, self.block_seconds - upper_s, percent)
        self.elapsed = 0.0

    def stage(self, percent, seconds):
        """Advance by seconds and return the stage to run now."""
        if self.plan is not None:
            self.elapsed += seconds
        replan = (
            self.plan is None
            or self.elapsed >= self.block_seconds
            or not self.powers[self.plan.lower] <= percent <= self.powers[self.plan.upper]
        )
        if replan:
            if self.plan is not None and self.elapsed < self.block_seconds:
                self.rest = 0.0  # a different pair: start clean
            self._new_plan(percent)
        elif percent != self.plan.percent and self.elapsed < self.plan.upper_seconds:
            # Same pair, new percent: stretch or shorten the upper part of this block.
            lo, hi = self.powers[self.plan.lower], self.powers[self.plan.upper]
            share = 0.0 if hi == lo else (percent - lo) / (hi - lo)
            upper = max(self.elapsed, min(self.block_seconds, share * self.block_seconds))
            self.plan = BlockPlan(self.plan.lower, self.plan.upper, upper, self.block_seconds - upper, percent)
        plan = self.plan
        return plan.upper if self.elapsed < plan.upper_seconds else plan.lower

    def seconds_to_switch(self):
        if self.plan is None:
            return None
        if self.elapsed < self.plan.upper_seconds:
            return self.plan.upper_seconds - self.elapsed
        return self.block_seconds - self.elapsed
