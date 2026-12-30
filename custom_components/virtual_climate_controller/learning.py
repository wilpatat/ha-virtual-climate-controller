"""Learning control in Home Assistant (mixin for the controller).

Watching phase: with intervention factor 0 % the learned advice is computed,
shown and learned from, but band control alone sends commands, exactly as
before. Above 0 % the mixed advice runs the heater in blocks of two adjacent
stages, on the room temperature instead of the Eurom reading.
"""
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import BACKEND_STAGE
from .core.band import STAGE_PERCENT, BandSettings, band_advice, stage_powers
from .core.learn import Advisor, Executor, Learner, forecast_room, mix, over_target
from .core.measure import CALIBRATION_MARGIN, LeadLearner

SAVE_EVERY = 600  # seconds


class LearningControl:
    def init_learning(self):
        # The room this device may belong to shares one Learner across its
        # members (see room.py); _own_learner is this device's private
        # fallback, used standalone and restored if it ever leaves its room.
        # self.learner is always the active one - shared or private.
        self._own_learner = Learner()
        self.learner = self._own_learner
        self.advisor = Advisor()
        self.executor = Executor(powers=stage_powers(self.values["power_low"], self.values["power_medium"]))
        self._over_target = False  # see core/learn.py's over_target()
        self.decision = {}
        self._learn_store = None
        self._since_save = 0.0
        self._last_learning_eval = None
        self.apply_tuning()

    @property
    def powers(self):
        """Percent of full power per stage of this heater."""
        return stage_powers(self.values["power_low"], self.values["power_medium"])

    def apply_tuning(self):
        """Push the tunable learning and heater-model values to the models.

        The heater lead per stage is the learned one once there are enough
        samples (room sensor needed); the setting is the start value.
        """
        v = self.values
        self.advisor.kp, self.advisor.ki = v["kp"], v["ki"]
        estimator = self.measurement.estimator
        learned = self.measurement.lead_learner
        estimator.lead_per_stage.update({
            stage: learned.value(stage) if learned.value(stage) is not None else v[f"lead_{stage}"]
            for stage in ("low", "medium", "high")})
        # A calibrated stage (measured with a room sensor) counts with its own
        # measured lead plus a margin, above the general maximum.
        estimator.stage_max = {stage: learned.value(stage) + CALIBRATION_MARGIN
                               for stage in ("low", "medium", "high") if learned.calibrated(stage)}
        estimator.lag_minutes = v["lag_minutes"]
        if self.executor.powers != self.powers:
            self.executor = Executor(powers=self.powers)

    async def load_learning(self):
        """Loads this device's own, private learner (its backup/restore copy and
        its standalone fallback), regardless of room membership. __init__.py's
        room-sync, which runs after this, points self.learner at the room's
        shared learner instead when this device is grouped."""
        self._learn_store = Store(self.hass, 1, f"virtual_climate_controller_{self.entry.entry_id}_learned")
        try:
            data = await self._learn_store.async_load()
            self._own_learner = Learner.from_dict(data)
            self.learner = self._own_learner
            self.measurement.saved_lead = (data or {}).get("heater_lead")
            self.measurement.lead_learner = LeadLearner.from_dict((data or {}).get("lead_learned"))
            self.apply_tuning()
        except Exception as exc:  # broken learned data never breaks control
            self.log(f"Learned values unreadable, starting fresh: {exc}", error=True)
            self._own_learner = Learner()
            self.learner = self._own_learner
            self.measurement.lead_learner = LeadLearner()

    async def save_learning(self):
        """Always backs up this device's own learner (so it has something to
        restore if it ever leaves its room); additionally saves the room's
        shared learner when this device belongs to one (see room.py)."""
        if self._learn_store:
            await self._learn_store.async_save({**self._own_learner.to_dict(),
                                                "heater_lead": self.measurement.lead_snapshot(),
                                                "lead_learned": self.measurement.lead_learner.to_dict()})
        if self.room is not None:
            await self.room.save_learner(self.hass)

    async def reset_learning(self):
        """Wipe the learned loss numbers. The calibration of reads too warm stays:
        it was measured with a room sensor that may be gone now."""
        self.learner.reset()
        self.measurement.forget_snapshot(room=True)
        self.advisor.slow = 0.0
        self.executor = Executor(powers=self.powers)
        self.apply_tuning()
        await self.save_learning()
        self.log("Learned values reset")
        self.update_decision()
        self.notify()

    async def reset_calibration(self):
        """Wipe what was learned about reads too warm per stage; the settings count again."""
        self.measurement.lead_learner.reset()
        self.measurement.forget_snapshot(lead=True)
        self.apply_tuning()
        await self.save_learning()
        self.log("Calibration of reads too warm reset")
        self.update_decision()
        self.notify()

    @property
    def intervention(self):
        return max(0.0, min(1.0, (self.room_settings.get("intervention") or 0.0) / 100.0))

    @property
    def learning_active(self):
        """Learned advice steers the heater (not only shown)."""
        return (
            self.power_control_enabled
            and self.preset == "comfort"
            and self.strategy == "learning"
            and self.intervention > 0
            and self.fan == "auto"
            and self.mode != "off"
            and not self.hold_active
        )

    @property
    def learning_usable(self):
        """Whether the current period may be learned from."""
        if not getattr(self, "keep_learning", True):
            return False, "learning paused"
        if self.mode == "off":
            return False, "thermostat off"
        if self.hold_active:
            return False, "hand control on the heater"
        if not self.power_control_enabled or self.preset != "comfort":
            return False, "VCC does not choose the stage"
        if self.fan != "auto":
            return False, "manual stage"
        if not self.available:
            return False, "heater unavailable"
        if self.room is not None and self.room.any_other_heating(self):
            return False, "other device in room heating"
        return True, None

    def learn_tick(self, seconds):
        """Called by measuring every interval."""
        if self.room is None or self.room.feeds_learner(self):
            usable, why = self.learning_usable
            if usable and self.room is not None and self.room.unknown_heat_next_to_heater(self):
                usable, why = False, "other device in room heating"
            power = self.powers.get(self.actual_power, 0) if self.available else 0
            self.learner.observe(
                seconds,
                power=power,
                room=self.room_temperature,
                outdoor=self.measurement.outdoor_effective,
                usable=usable,
                why_not=why,
                target=self.target,
            )
        if self.learning_active and self.room_temperature is not None:
            shortfall = self.target - self.room_temperature
            self.advisor.integrate(seconds, shortfall, self._integrator_saturated(shortfall))
        else:
            self.advisor.slow = 0.0
        self._since_save += seconds
        if self._since_save >= SAVE_EVERY:
            self._since_save = 0.0
            self.hass.async_create_task(self.save_learning())
        self.update_decision()
        if self.learning_active and self._startup_ready:
            self.hass.async_create_task(self.evaluate())

    def _integrator_saturated(self, shortfall):
        """Whether more slow correction could change anything right now (anti-windup).

        Not only a request at 0 or 100 %: the learned advice itself can be clamped at
        100 % while the request is lower (at an intervention factor of 50 % the band
        keeps the other half, so 0.5 x 60 + 0.5 x 100 = 80 %), and the house or room
        power limit can hold the stage below what was asked. In both cases the room
        stays short whatever the slow correction adds, and adding it anyway winds up a
        demand that overshoots once the heater is free again (bouwplan V11,
        "regelkringen tijdens een blokkade", 2026-12-23).
        """
        if self.decision.get("requested") in (0.0, 100.0):
            return True
        learned = self.decision.get("learned")
        if learned is not None and ((learned >= 100.0 and shortfall > 0) or (learned <= 0.0 and shortfall < 0)):
            return True
        return bool(getattr(self, "power_limit", None)) and shortfall > 0

    def update_decision(self, stage=None):
        """Compute every step of the advice, for diagnostics and the sidebar."""
        room, eurom = self.room_temperature, self.current
        if room is None or eurom is None:
            self.decision = {}
            return self.decision
        outdoor = self.measurement.outdoor_effective
        delta = float(self.target) - float(room)
        band = band_advice(delta, self.commanded, self.fan, BandSettings.from_values(self.values), self.powers)
        learned = self.advisor.advise(self.learner, self.target, room, outdoor)
        self._over_target = over_target(self._over_target, self.target - room)
        requested, why = mix(band.percent, learned.percent, self.intervention, self.target - room, self._over_target)
        preview = Executor(powers=self.powers)
        preview.stage(requested, 0)
        plan = self.executor.plan if self.learning_active and self.executor.plan else preview.plan
        self.decision = {
            "eurom_reading": eurom,
            "lead": self.measurement.lead,
            "room": round(room, 2),
            "room_source": self.measurement.room_source,
            "target": self.target,
            "shortfall": round(self.target - room, 2),
            "outdoor": outdoor,
            "band_stage": band.stage,
            "band": band.percent,
            "band_reason": band.explanation,
            "base": round(learned.base, 1),
            "base_source": learned.base_source,
            "correction": round(learned.correction, 1),
            "slow": round(learned.slow, 1),
            "learned": round(learned.percent, 1),
            "learned_minus_band": round(learned.percent - band.percent, 1),
            "intervention": round(self.intervention * 100),
            "requested": round(requested, 1),
            "mix_reason": why,
            "plan": plan.describe() if plan else None,
            "rest_seconds": round(self.executor.rest),
            "applied": "learning" if self.learning_active else "band",
            "stage": stage or self.commanded,
            "power_limit": getattr(self, "power_limit", None),
        }
        self.decision["forecast"], self.decision["forecast_without"] = self._forecasts(room, outdoor, learned.base)
        self.decision["allocated"] = self.allocated_demand_percent
        self.decision["house_allocated"] = self.house_allocated_demand_percent
        return self.decision

    def _forecasts(self, room, outdoor, base):
        """Expected room for the next hour with the current intervention and band-only."""
        if outdoor is None or room is None:
            self.decision["expected_demand"] = None
            return None, None
        settings = BandSettings.from_values(self.values)
        powers = self.powers
        target, factor = float(self.target), self.intervention

        def controller(share):
            state = {"stage": self.commanded if self.commanded in STAGE_PERCENT else "off", "held": self._over_target}

            def power(temp):
                if self.mode == "off":
                    return 0.0
                band = band_advice(target - temp, state["stage"], self.fan, settings, powers)
                learned = self.advisor.advise(self.learner, target, temp, outdoor).percent
                state["held"] = over_target(state["held"], target - temp)
                percent, _ = mix(band.percent, learned, share, target - temp, state["held"])
                state["stage"] = band.stage
                return percent
            return power

        with_learning = controller(factor)
        forecast = forecast_room(room, outdoor, target, base, with_learning)
        # Same generic 0-100 % demand as demand_percent (see controller.py),
        # just evaluated one more time at the forecast's own last room
        # estimate, for the CV-overzicht's "expected over the coming hour"
        # (docs/design/setpoint-thermostats.md, fase 5 in the development plan).
        self.decision["expected_demand"] = round(with_learning(forecast[-1][1]), 1) if forecast else None
        return forecast, forecast_room(room, outdoor, target, base, controller(0.0))

    async def _run_learning(self):
        """One learning-control step; the caller holds the lock and did the safety checks."""
        now = dt_util.utcnow()
        seconds = (now - self._last_learning_eval).total_seconds() if self._last_learning_eval else 0.0
        self._last_learning_eval = now
        decision = self.update_decision()
        # Fase 4c/4d: a higher-priority sibling already covering the room
        # (room.py) or a higher house-priority room already using the
        # boiler (house.py) reduces what this stage acts on. Without any
        # priority set this is unchanged, decision["requested"] itself.
        stage = self.executor.stage(decision["house_allocated"], seconds)
        # The house and room power limit applies here too, not only in band
        # control (pre-beta review 2026-12-23: learning control skipped it).
        limited = False
        if self.backend_kind == BACKEND_STAGE:
            capped = self._power_capped_stage(stage)
            limited = capped != stage
            if limited:
                self.log(f"Power limit: {stage} -> {capped}", "detail")
                stage = capped
        decision = self.update_decision(stage)
        self.pending = self.deadline = None
        if stage == "off":
            await self._apply_off("Off for the power limit" if limited
                                  else f"Learning control: {decision['mix_reason']}, plan {decision['plan']}")
            return
        if stage != self.commanded or self.actual_power != stage or self._resync or self._force_apply:
            await self._sync_comfort(stage)
            self._resync = False
            self.log(f"Learning control: {stage} ({decision['requested']:.0f} %, plan {decision['plan']})")
        self.status = f"Learning control: {stage}"
        self.reason = (f"Requested {decision['requested']:.0f} % = mix of band {decision['band']} % and "
                       f"learned {decision['learned']:.0f} % at {decision['intervention']} %")
