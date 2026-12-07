"""Learning control in Home Assistant (mixin for the controller).

Watching phase: with intervention factor 0 % the learned advice is computed,
shown and learned from, but band control alone sends commands, exactly as
before. Above 0 % the mixed advice runs the heater in blocks of two adjacent
stages, on the room temperature instead of the Eurom reading.
"""
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .core.band import STAGE_PERCENT, BandSettings, band_advice
from .core.learn import Advisor, Executor, Learner, forecast_room, mix

SAVE_EVERY = 600  # seconds


class LearningControl:
    def init_learning(self):
        self.strategy = "learning"
        self.learner = Learner()
        self.advisor = Advisor()
        self.executor = Executor()
        self.decision = {}
        self._learn_store = None
        self._since_save = 0.0
        self._last_learning_eval = None
        self.apply_tuning()

    def apply_tuning(self):
        """Push the tunable learning and heater-model values to the models."""
        v = self.values
        self.advisor.kp, self.advisor.ki = v["kp"], v["ki"]
        estimator = self.measurement.estimator
        estimator.lead_per_stage.update(low=v["lead_low"], medium=v["lead_medium"], high=v["lead_high"])
        estimator.lag_minutes = v["lag_minutes"]

    async def load_learning(self):
        self._learn_store = Store(self.hass, 1, f"eurom_virtual_climate_{self.entry.entry_id}_learned")
        try:
            data = await self._learn_store.async_load()
            self.learner = Learner.from_dict(data)
            self.measurement.saved_lead = (data or {}).get("heater_lead")
        except Exception as exc:  # broken learned data never breaks control
            self.log(f"Learned values unreadable, starting fresh: {exc}", error=True)
            self.learner = Learner()

    async def save_learning(self):
        if self._learn_store:
            await self._learn_store.async_save({**self.learner.to_dict(),
                                                "heater_lead": self.measurement.lead_snapshot()})

    async def reset_learning(self):
        self.learner.reset()
        self.advisor.slow = 0.0
        self.executor = Executor()
        await self.save_learning()
        self.log("Learned values reset")
        self.update_decision()
        self.notify()

    @property
    def intervention(self):
        return max(0.0, min(1.0, self.values.get("intervention", 0.0) / 100.0))

    @property
    def learning_active(self):
        """Learned advice steers the heater (not only shown)."""
        return (
            self.power_control_enabled
            and self.preset == "comfort"
            and self.strategy == "learning"
            and self.intervention > 0
            and self.fan == "auto"
            and self.mode == "heat"
        )

    @property
    def learning_usable(self):
        """Whether the current period may be learned from."""
        if self.mode != "heat":
            return False, "thermostat off"
        if not self.power_control_enabled or self.preset != "comfort":
            return False, "VCC does not choose the stage"
        if self.fan != "auto":
            return False, "manual stage"
        if not self.available:
            return False, "heater unavailable"
        return True, None

    def learn_tick(self, seconds):
        """Called by measuring every interval."""
        usable, why = self.learning_usable
        power = STAGE_PERCENT.get(self.actual_power, 0) if self.available else 0
        self.learner.observe(
            seconds,
            power=power,
            room=self.room_temperature,
            outdoor=self.measurement.outdoor_temperature,
            usable=usable,
            why_not=why,
        )
        if self.learning_active and self.room_temperature is not None:
            saturated = self.decision.get("requested") in (0.0, 100.0)
            self.advisor.integrate(seconds, self.target - self.room_temperature, saturated)
        else:
            self.advisor.slow = 0.0
        self._since_save += seconds
        if self._since_save >= SAVE_EVERY:
            self._since_save = 0.0
            self.hass.async_create_task(self.save_learning())
        self.update_decision()
        if self.learning_active and self._startup_ready:
            self.hass.async_create_task(self.evaluate())

    def update_decision(self, stage=None):
        """Compute every step of the advice, for diagnostics and the sidebar."""
        room, eurom = self.room_temperature, self.current
        if room is None or eurom is None:
            self.decision = {}
            return self.decision
        outdoor = self.measurement.outdoor_temperature
        delta = float(self.target) - float(eurom)
        band = band_advice(delta, self.commanded, self.fan, BandSettings.from_values(self.values))
        learned = self.advisor.advise(self.learner, self.target, room, outdoor)
        requested, why = mix(band.percent, learned.percent, self.intervention, self.target - room)
        preview = Executor()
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
        }
        self.decision["forecast"], self.decision["forecast_without"] = self._forecasts(room, outdoor, learned.base)
        return self.decision

    def _forecasts(self, room, outdoor, base):
        """Expected room for the next hour with the current intervention and band-only."""
        if outdoor is None or room is None:
            return None, None
        settings = BandSettings.from_values(self.values)
        leads = self.measurement.estimator.lead_per_stage
        target, factor = float(self.target), self.intervention

        def controller(share):
            state = {"stage": self.commanded if self.commanded in STAGE_PERCENT else "off"}

            def power(temp):
                if self.mode == "off":
                    return 0.0
                reading = temp + leads.get(state["stage"], 0.0)
                band = band_advice(target - reading, state["stage"], self.fan, settings)
                learned = self.advisor.advise(self.learner, target, temp, outdoor).percent
                percent, _ = mix(band.percent, learned, share, target - temp)
                state["stage"] = band.stage
                return percent
            return power

        return (forecast_room(room, outdoor, target, base, controller(factor)),
                forecast_room(room, outdoor, target, base, controller(0.0)))

    async def _run_learning(self):
        """One learning-control step; the caller holds the lock and did the safety checks."""
        now = dt_util.utcnow()
        seconds = (now - self._last_learning_eval).total_seconds() if self._last_learning_eval else 0.0
        self._last_learning_eval = now
        decision = self.update_decision()
        stage = self.executor.stage(decision["requested"], seconds)
        decision = self.update_decision(stage)
        self.pending = self.deadline = None
        if stage == "off":
            await self._apply_off(f"Learning control: {decision['mix_reason']}, plan {decision['plan']}")
            return
        if stage != self.commanded or self.actual_power != stage or self._resync or self._force_apply:
            await self._sync_comfort(stage)
            self._resync = False
            self.log(f"Learning control: {stage} ({decision['requested']:.0f} %, plan {decision['plan']})")
        self.status = f"Learning control: {stage}"
        self.reason = (f"Requested {decision['requested']:.0f} % = mix of band {decision['band']} % and "
                       f"learned {decision['learned']:.0f} % at {decision['intervention']} %")
