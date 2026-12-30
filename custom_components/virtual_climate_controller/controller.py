"""State-based virtual thermostat. HA-side safety is not a hardware failsafe."""
import asyncio
import logging
import time
from datetime import timedelta
from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.exceptions import HomeAssistantError
from homeassistant.core import callback, CoreState
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.util import dt as dt_util
from .const import BACKEND_CV_ZONE, BACKEND_ELECTRIC_SETPOINT, BACKEND_SETPOINT, BACKEND_STAGE, CONF_BACKEND_TYPE, CONF_FLOOR_HEATING, CONF_HEATER_ENTITY, CONF_ROOM_SENSORS, CONF_ZONE_ENTITIES, DEFAULTS, DOMAIN, OLD_LEAD_DEFAULTS, TUNING
from . import room_settings as rs
from .core.band import BandSettings, band_advice, stage_percent
from .core import power_limit as pl
from .core.power_allocation import allocate_house_power
from .core.relay_learning import RelayObserver
from .core.energy_estimate import EnergyEstimate
from .measuring import Measurement
from .feedback import FeedbackMonitor, PENDING_GRACE_SECONDS
from .eurom import StageBackend
from .setpoint_backend import SetpointBackend
from .cv_zone_backend import CvZoneBackend
from .learning import LearningControl
from .storage import SettingsStore
from .timers import call_later as async_call_later

_LOGGER = logging.getLogger(__name__)
LEVELS = {"basis": 0, "detail": 1, "debug": 2}
OPERATING_MODES = ("learning", "band", "eco", "passthrough")
MANUAL_POWERS = ("auto", "off", "low", "medium", "high")


def manual_power_options(backend_kind):
    """Which Manual power stages make sense for a backend_kind - 2026-12-21, the owner
    pointed out a thermostatic valve (cv_zone) has no Low/Medium/High (those only exist
    for backend_kind "stage", see output_percent/_power_capped_stage below). Off still
    works for every backend_kind (self.fan == "off" is checked unconditionally in
    _evaluate), so it - and Auto - stay available everywhere.
    """
    if backend_kind == BACKEND_STAGE:
        return MANUAL_POWERS
    return ("auto", "off")


def startup_mode(stored):
    """De stand waarmee VCC start. Een nieuw apparaat (nog geen opgeslagen gegevens) start op Auto;
    na een herstart geldt de bewaarde stand, net als voorheen (een oud bestand zonder stand: Uit)."""
    if not stored:
        return "auto"
    return public_mode(stored.get("mode", "off"))


def public_mode(value):
    """The thermostat's modes (0.8.0b8): Off and Auto.

    Auto: VCC regulates to the target by itself; a manual stage is chosen
    with the fan buttons, or by hand on the Eurom. There is no Heat on
    purpose: Smart Heating Control always picks Heat when a thermostat offers
    it (and turns Auto back into Heat), and only sends Auto when Heat is
    missing. A Heat request (an old automation, turn_on) is taken as Auto.
    """
    value = str(value)
    if value in ("heat", "auto"):
        return "auto"
    if value == "off":
        return value
    raise ValueError(value)


def device_mode(value):
    """1:1 passthrough lets the Eurom heat to its own setpoint."""
    return "heat" if value == "auto" else value

# Keuze 3, stap 1: hoe vaak een elektrische kachel een nieuwe geleerde schatting krijgt (seconden).
LEARN_INTERVAL_SECONDS = 30
# Stepping up on a measured (P1) connection needs this much room to spare.
POWER_STEP_UP_MARGIN_W = 200.0


NUDGE_KEY = f"{DOMAIN}_power_nudge"
NUDGE_WAIT_SECONDS = 10  # a device that does not answer may not hold up the next round


async def _nudge_rounds(hass):
    """Every heater on the house connection decides again, once, for all claims collected so far."""
    try:
        while claimers := hass.data.get(NUDGE_KEY):
            hass.data[NUDGE_KEY] = set()
            only = next(iter(claimers)) if len(claimers) == 1 else None
            tasks = [
                hass.async_create_task(other.evaluate(), eager_start=False)
                for other in list(hass.data.get(DOMAIN, {}).values())
                if other is not only and getattr(other, "backend_kind", None) in (BACKEND_STAGE, BACKEND_ELECTRIC_SETPOINT)
                and getattr(other, "_startup_ready", False) and callable(getattr(other, "evaluate", None))
            ]
            if tasks:
                await asyncio.wait(tasks, timeout=NUDGE_WAIT_SECONDS)
    finally:
        hass.data.pop(NUDGE_KEY, None)


class Controller(StageBackend, LearningControl):
    def __init__(self, hass, entry):
        self.power_limit = None  # why the power limit holds this heater lower, for the panel
        self._seen_draw = 0  # what it was last seen taking (_check_draw)
        self.requested_watts = None  # load balancing: the stage this heater asks for now, in W (reserved)
        self.allowance_watts = None  # load balancing: the most this heater may use now, in W (for the panel)
        # Vermogen leren (panel_power_learn.py): zolang dit aan staat, stuurt VCC het apparaat niet,
        # anders zet de regelaar een kachel die de meting aanzet meteen weer uit.
        self.power_learning = False
        self.hass, self.entry = hass, entry
        self.source = entry.data[CONF_HEATER_ENTITY]
        self.name = entry.title
        self.backend_kind = entry.data.get(CONF_BACKEND_TYPE, BACKEND_STAGE)
        # Vloerverwarming: alleen een eigenschap voor de tekening (zie const.CONF_FLOOR_HEATING).
        # BEWAARD VOOR LATER, NIET OPRUIMEN: floor_heating is alleen een eigenschap voor het icoon op de
        # apparaatkaart (vloer met warmtestralen). Hij heeft geen invloed op de regeling, het vermogen of de
        # huisgrens. Bij elk apparaattype bewaard, zodat een latere regeling er op kan bouwen.
        self.floor_heating = bool(entry.data.get(CONF_FLOOR_HEATING, False))
        self.setpoint_backend = SetpointBackend(hass, self.source, log=self.log) if self.backend_kind in (BACKEND_SETPOINT, BACKEND_ELECTRIC_SETPOINT) else None
        # Elektrische thermostaat: aan of uit binnen de grenzen (zie _evaluate_electric).
        self._electric_on = False
        self.zone_entities = entry.data.get(CONF_ZONE_ENTITIES, [self.source]) if self.backend_kind == BACKEND_CV_ZONE else None
        self.cv_zone_backend = CvZoneBackend(hass, self.zone_entities, log=self.log) if self.backend_kind == BACKEND_CV_ZONE else None
        # This device's own settings. The room's settings (room_settings.py) are not in here:
        # they are read through room_settings, from the one place the room keeps them.
        self.values = {key: value for key, value in DEFAULTS.items() if key not in rs.ROOM_NUMBERS}
        # The room settings while this device is a room of one (no area); see room_settings.py.
        self._own_room = rs.defaults()
        self._room_settings_pending = False  # its own store still holds room settings
        # True once start() has loaded everything: only then may a room take this device in
        # (__init__._sync_rooms). Devices start side by side after a restart; one still
        # loading would otherwise join with default settings and its own learner unset.
        self.started = False
        self.target = 20.0
        self.mode, self.preset, self.fan = "off", "comfort", "auto"
        self.log_level = "basis"
        self.power_control_enabled = True
        self._eco_requested = False
        self._passthrough_write = False
        self.commanded = "unknown"
        self.pending = self.deadline = None
        self.status, self.reason, self.last_action = "Starting", "", ""
        self._listeners = []
        self._unsub_source = self._unsub_timer = None
        # Keuze 3, stap 1 (2026-12-26): geleerd verbruik van een elektrische kachel. Alleen ter info:
        # de regeling gebruikt het ingestelde vermogen; de waarde staat in de kaart met betrouwbaarheid.
        self._observer = RelayObserver()
        # Geschat verbruik vandaag (buffer V10, 27 dec): alleen een schatting, telt niet mee voor de huisgrens.
        self.energy = EnergyEstimate()
        self.learned_power = None
        self._last_estimate = 0.0
        self._unsub_learn = None
        self._lock = asyncio.Lock()
        self._reconciling = False
        self._limit_checked = False  # this evaluation asked the power limit for a stand
        self._resync = True
        self._last_physical_available = False
        self._fault_notice = False  # a Notificaties entry is shown for this device (see _update_fault_notice)
        self._last_debug = None
        self._force_apply = False
        self._awaiting_fan = None
        self._last_confirmed_fan = None
        self._off_retry_at = None
        self._off_attempts = 0
        self.physical_override_enabled = True
        # V27: a setpoint set by hand on this device itself (not on its VCC entity or the
        # room) applies to this device only; the rest of the room keeps the room target and
        # regulates around it. Ends when the room target is set again (room.py).
        self.deviating = False
        # The last room target this device followed; kept across a restart, so the room
        # still knows its target when every member deviates (room.py target_without).
        self.room_target = None
        self.feedback = FeedbackMonitor(self)
        self._last_snapshot = None
        self._settings_timer = None
        self._startup_unsub = None
        self._startup_ready = False
        self._external_off_latched = False
        self._deferred_timer = None
        self.fan_expires = None
        self._fan_expiry_timer = None
        self.hold_until = None
        self._hold_timer = None
        self._fan_from_device = False
        self._mode_before_off = "auto"
        self.advice = None
        self.measurement = Measurement(self)
        self.room = None  # set by __init__.py when this device's entry has a CONF_ROOM; see room.py
        self.init_learning()

    @property
    def room_settings(self):
        """The settings of this device's room (room_settings.py): kept by the room when the
        device is in an area, by the device itself when it is a room of one."""
        return self.room.settings if self.room is not None else self._own_room

    @property
    def strategy(self):
        return self.room_settings["strategy"]

    @property
    def keep_learning(self):
        """Off: learned values are frozen, still used. One value per room."""
        return self.room_settings["keep_learning"]

    def setting(self, key):
        """A number setting (number.SPECS), wherever it is kept: the room's or this device's."""
        return self.room_settings.get(key) if key in rs.ROOM_NUMBERS else self.values.get(key)

    async def set_room_setting(self, key, value):
        """Change a setting of this device's room, in the one place the room keeps it.
        Returns whether it changed; ValueError for a value it cannot be."""
        value = rs.normalize(key, value)
        if self.room is not None:
            return await self.room.set_setting(self.hass, key, value)
        old = self._own_room.get(key)
        if old == value:
            return False
        self._own_room[key] = value
        self._room_settings_pending = True
        await self.save()
        await self.room_setting_changed(key, old)
        return True

    async def room_setting_changed(self, key, old):
        """A setting of this device's room changed (here or on a roommate): act on it."""
        new = self.room_settings.get(key)
        self.log(f"Room setting {rs.LABELS[key]}: {rs.text(key, old)} -> {rs.text(key, new)}", "detail")
        if key in ("intervention", "strategy"):
            self.executor = self.executor.__class__(powers=self.powers)
            if key == "intervention":
                self.advisor.slow = 0.0
            self._resync = True
        if key == "keep_learning":
            await self.save_learning()
        if key == CONF_ROOM_SENSORS:
            self.measurement.refresh_group()
        if key in TUNING:
            self.apply_tuning()
            self.update_decision()
        self.notify()
        # A changed room maximum or priority is worked out again straight away (S5, 2026-12-26):
        # the settle timer runs evaluate() 1.5 s after the last change, not after the next poll.
        if key in ("intervention", "strategy", CONF_ROOM_SENSORS, "room_max_power_watts",
                   "house_priority", "room_priority"):
            if self._settings_timer:
                self._settings_timer()
            self._settings_timer = async_call_later(self.hass, 1.5, self._settings_due)

    @property
    def physical(self):
        # One unreachable valve must not stop the zone: the first that answers speaks for it.
        for entity_id in getattr(self, "zone_entities", None) or ():
            state = self.hass.states.get(entity_id)
            if state is not None and state.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                return state
        return self.hass.states.get(self.source)

    @property
    def available(self):
        state = self.physical
        return state is not None and state.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN)

    @property
    def current(self):
        state = self.physical
        return state.attributes.get("current_temperature") if state else None

    @property
    def delta(self):
        """Target minus the room temperature that the thermostat shows (and SHC sees)."""
        try:
            room = self.room_temperature
            return round(float(self.target) - float(room if room is not None else self.current), 3)
        except (TypeError, ValueError):
            return None

    @property
    def remaining(self):
        return max(0, round((self.deadline - dt_util.utcnow()).total_seconds())) if self.deadline else 0

    @property
    def control_strategy(self):
        """Internal automatic power strategy independent of public HVAC mode."""
        return "automatic_temperature_control" if self.power_control_enabled else "passthrough"

    @property
    def heating_permitted(self):
        """Public Heat allows regulation; Off disables output."""
        return self.mode != "off"

    @property
    def hold_active(self):
        """Hand control on the Eurom: VCC follows the device and sends nothing."""
        return self.hold_until is not None

    @property
    def operating_mode(self):
        """Internal way of reaching the target, hidden from the thermostat."""
        if not self.power_control_enabled:
            return "passthrough"
        if self.preset == "eco":
            return "eco"
        return "learning" if self.strategy == "learning" else "band"

    @property
    def actual_power(self):
        if not self.available:
            return "unknown"
        return "off" if self.physical.state == "off" else (self.physical.attributes.get("fan_mode") or "unknown")

    def subscribe(self, listener):
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener) if listener in self._listeners else None

    def notify(self):
        for listener in list(self._listeners):
            listener()

    def _migrate_lead_defaults(self, saved):
        """0.8.1b4: the factory lead values (2.3/3.5/5.9) moved to 0.0.

        An installation that still has exactly the old factory values (never
        changed, and not learned from a room sensor) is reset once to 0.0: the
        heater lead now counts for at most lead_cap anyway, so these never did
        anything on their own; keeping them risks the 2026-12-08 overheating
        if someone later raises lead_cap without calibrating first.
        """
        if saved.get("lead_defaults_migrated"):
            return
        self.values["lead_defaults_migrated"] = 1.0  # marker; never read back as a tuning value
        if all(saved.get(k) == v for k, v in OLD_LEAD_DEFAULTS.items()):
            self.values.update({k: 0.0 for k in OLD_LEAD_DEFAULTS})

    async def start(self):
        self.store = SettingsStore(self.hass, self.entry.entry_id)
        stored = await self.store.async_load()
        saved = stored or {}
        self.measurement.restore_guards(saved.get("guards"))  # first: start() may save again
        self.values.update({k: float(saved[k]) for k in DEFAULTS if k in saved and k not in rs.ROOM_NUMBERS})
        self._own_room, self._room_settings_pending = rs.from_saved(saved, self.entry.options)
        self._migrate_lead_defaults(saved)
        self.apply_tuning()
        physical = self.physical
        initial = physical.attributes.get("temperature") if physical else None
        self.target = float(saved.get("target") if saved.get("target") is not None else (initial if initial is not None else 20))
        try:
            self.mode = startup_mode(stored)
        except ValueError:
            self.mode = "off"
        self.preset = saved.get("preset", "comfort")
        self.fan = saved.get("fan", "auto")
        self.log_level = saved.get("log_level", "basis")
        self.power_control_enabled = bool(saved.get("power_control_enabled", True))
        self.physical_override_enabled = bool(saved.get("physical_override_enabled", True))
        self.deviating = bool(saved.get("deviating", False))
        self.learned_power = saved.get("learned_power")
        self.room_target = saved.get("room_target", None if self.deviating else self.target)
        await self.load_learning()
        if self.preset not in ("comfort", "eco"):
            self.preset = "comfort"
        if self.fan not in MANUAL_POWERS:
            self.fan = "auto"
        if self.fan == "off" and self.backend_kind != BACKEND_STAGE and not saved.get("manual_off_works"):
            self.fan = "auto"  # up to 0.11.0b3 a manual Off did nothing for a thermostat or valve
        expires = dt_util.parse_datetime(saved["fan_expires"]) if saved.get("fan_expires") else None
        if self.fan != "auto" and expires is not None:
            if expires <= dt_util.utcnow():
                self.fan = "auto"
            else:
                self._schedule_fan_expiry(expires)
        elif self.fan != "auto" and self.power_control_enabled:
            self._update_fan_expiry()  # a manual stage without expiry (older versions)
            await self.save()  # keep that end time, so a restart does not push it back
        if self.log_level not in LEVELS:
            self.log_level = "basis"
        if CONF_ROOM_SENSORS in self.entry.options:
            # Before 0.10 the room sensors were config entry options: they are a room
            # setting now (room_settings.py). Saved here first (a room of one, until the
            # room takes them), then taken out of the options. No update listener yet
            # during setup, so this does not reload.
            await self.save()
            options = {k: v for k, v in self.entry.options.items() if k != CONF_ROOM_SENSORS}
            self.hass.config_entries.async_update_entry(self.entry, options=options)
        sources = self.zone_entities if self.backend_kind == BACKEND_CV_ZONE else [self.source]
        self._unsub_source = async_track_state_change_event(self.hass, sources, self._changed)
        if self.backend_kind == BACKEND_ELECTRIC_SETPOINT:
            self._subscribe_learning()
        self.measurement.heater_reading(self.current)
        self.measurement.start()
        self.status = "Waiting for physical heater" if not self.available else "Synchronizing"
        self._last_physical_available = self.available
        self._last_snapshot = self.snapshot()
        if not self.power_control_enabled:
            self._mirror_physical()
        # Never send control commands before Home Assistant has started.
        if self.hass.state == CoreState.running:
            self._startup_ready = True
            self._update_fault_notice()
            self._unsub_timer = async_call_later(self.hass, 0.5, self._on_timer)
        else:
            self.status = "Waiting for Home Assistant startup"
            self._startup_unsub = self.hass.bus.async_listen_once("homeassistant_started", self._on_started)
        self.started = True

    @callback
    def _on_started(self, event):
        self._startup_unsub = None
        self._startup_ready = True
        self._update_fault_notice()
        self.log("Home Assistant started; physical synchronization enabled")
        self._unsub_timer = async_call_later(self.hass, 0.5, self._on_timer)

    def _update_fault_notice(self):
        """Een echte storing (het apparaat is niet bereikbaar) komt in Notificaties, en de melding
        gaat weg zodra het apparaat weer bereikbaar is. Alleen fouten: een beperking door de huisgrens
        is geen storing en krijgt geen melding (besluit eigenaar, 2026-12-24)."""
        from homeassistant.components import persistent_notification
        # A zone with one unreachable valve is still driven, but that valve is a fault too.
        faulted = self._startup_ready and (not self.available or bool(self.unreachable_valves()))
        total = not self.available
        if faulted == self._fault_notice and (not faulted or total == getattr(self, "_fault_total", total)):
            return
        self._fault_notice, self._fault_total = faulted, total
        notification_id = f"{DOMAIN}_unavailable_{self.entry.entry_id}"
        if faulted:
            persistent_notification.async_create(
                self.hass, f"{self.name} is not reachable. Check the device in Home Assistant." if total else
                f"{self.name}: {', '.join(self.unreachable_valves())} not reachable; the other valves are still "
                "controlled. Check the device in Home Assistant.",
                title="Virtual Climate Controller", notification_id=notification_id)
        else:
            persistent_notification.async_dismiss(self.hass, notification_id)

    def unreachable_valves(self):
        """The valves of a zone that do not answer, by name."""
        out = []
        for entity_id in getattr(self, "zone_entities", None) or ():
            state = self.hass.states.get(entity_id)
            if state is None or state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                name = state.attributes.get("friendly_name") if state else None
                out.append(name or entity_id)
        return out

    def dismiss_fault_notice(self):
        """Dempen vanuit het Huis-overzicht (eigenaar, 2026-12-24): de melding gaat uit Notificaties,
        maar voor deze storing blijft het zo. _fault_notice blijft waar, dus er komt geen nieuwe
        melding tot het apparaat weer bereikbaar is en daarna opnieuw wegvalt."""
        from homeassistant.components import persistent_notification
        persistent_notification.async_dismiss(self.hass, f"{DOMAIN}_unavailable_{self.entry.entry_id}")

    def _clear_fault_notice(self):
        """Bij het afsluiten van dit apparaat (reload, verwijderen) hoort de melding weg te gaan."""
        from homeassistant.components import persistent_notification
        if self._fault_notice:
            self._fault_notice = False
            persistent_notification.async_dismiss(self.hass, f"{DOMAIN}_unavailable_{self.entry.entry_id}")

    async def save(self):
        data = {"target": self.target, "mode": self.mode, "preset": self.preset, "fan": self.fan, "log_level": self.log_level, "power_control_enabled": self.power_control_enabled, "physical_override_enabled": self.physical_override_enabled, "deviating": self.deviating, "room_target": self.room_target, "fan_expires": self.fan_expires.isoformat() if self.fan_expires else None, "learned_power": self.learned_power, "guards": self.measurement.guard_state(), "manual_off_works": True, **self.values}
        if self.room is None:
            # A room of one keeps its room settings itself; in a room, the room keeps them
            # (room.py) and this device stores no copy.
            data.update(rs.clone(self._own_room))
        await self.store.async_save(data)

    async def stop(self):
        self.measurement.stop()
        # Awaited, not fired-and-forgotten: a reload that reads the learn
        # store right after this (e.g. restoring a backup into a freshly
        # added heater) must not race this unload's own save and get the
        # unload's stale, pre-restore data instead.
        await self.save_learning()
        self.feedback.stop()
        self._cancel_fan_expiry()
        self._cancel_hold_timer()
        self._clear_fault_notice()
        if self._startup_unsub:
            self._startup_unsub()
            self._startup_unsub = None
        if self._settings_timer:
            self._settings_timer()
            self._settings_timer = None
        if self._deferred_timer:
            self._deferred_timer()
            self._deferred_timer = None
        if self._unsub_source:
            self._unsub_source()
        if self._unsub_learn:
            self._unsub_learn()
            self._unsub_learn = None
        self._cancel()

    def _subscribe_learning(self):
        """Keuze 3, stap 1: meekijken met de P1-meter van het huis en het relais van deze kachel."""
        house = self.hass.data.get(f"{DOMAIN}_house")
        p1 = getattr(house, "p1_power_sensor", None) if house is not None else None
        if not p1:
            return
        self._unsub_learn = async_track_state_change_event(self.hass, [p1, self.source], self._observe_electric)

    @callback
    def _observe_electric(self, event):
        """Eén waarneming per P1- of relais-wijziging. Elke LEARN_INTERVAL_SECONDS een nieuwe schatting; die
        wordt alleen bewaard als er een is (een schatting zonder genoeg stappen wist de vorige niet)."""
        house = self.hass.data.get(f"{DOMAIN}_house")
        if house is None:
            return
        physical = self.physical
        on = physical is not None and physical.attributes.get("hvac_action") == "heating"
        now = time.monotonic()
        self._observer.add(now, house.p1_watts(self.hass), on)
        if now - self._last_estimate < LEARN_INTERVAL_SECONDS:
            return
        self._last_estimate = now
        estimate = self._observer.estimate()
        known = self.learned_power or {}
        worse = estimate is not None and known.get("watts") is not None and (
            estimate["watts"] is None or (known.get("reliable") and not estimate["reliable"]))
        if estimate is not None and not worse and estimate != self.learned_power:
            self.learned_power = estimate
            self.notify()
            self.hass.async_create_task(self.save())

    def _cancel(self, clear=True):
        if self._unsub_timer:
            self._unsub_timer()
            self._unsub_timer = None
        if clear:
            self.pending = self.deadline = None

    def physical_value(self, field):
        if not self.available:
            return None
        return self.physical.state if field == "hvac_mode" else self.physical.attributes.get(field)

    def snapshot(self):
        return {key: self.physical_value(key) for key in ("temperature", "fan_mode", "hvac_mode", "preset_mode")}

    @property
    def room_temperature(self):
        """Room temperature as VCC uses it for display (and later for control).

        A device in a VCC-room shares one room reading with its siblings (see
        room.py): whichever member has a room sensor group configured speaks
        for all of them, so the others don't need their own.
        """
        if self.room is not None:
            return self.room.room_temperature
        return self.measurement.room_temperature

    @property
    def demand_percent(self):
        """How much of "full heating" this room needs right now (0-100), the
        same number for every backend_kind (see docs/design/setpoint-thermostats.md,
        "Bijgesteld 2026-12-14"). The band/learn pipeline (learning.py's
        update_decision, run for every backend_kind via learn_tick) already
        computes this; only the stage backend acts on it today, through the
        Executor's block planning. A setpoint or cv_zone backend can read the
        same number to decide how hard to call for heat, without needing to
        know what a "stage" is.
        """
        return self.decision.get("requested")

    @property
    def expected_demand_percent(self):
        """demand_percent's own best guess of itself an hour from now (0-100),
        from the same forecast the Overzicht tab's chart already draws
        (learning.py's _forecasts). None without an outdoor reading or room
        estimate, same as the chart. Used by the CV-overzicht (fase 5): a
        room asking 0 % right now but already building up a demand shows
        that here, instead of reading as "nothing going on".
        """
        return self.decision.get("expected_demand")

    @property
    def output_percent(self):
        """How much of this device's own full output it is delivering right
        now (0-100), the same generic unit as demand_percent but measured
        instead of requested - what a sibling's allocate() (room.py, fase
        4c) subtracts from what it still asks for. Stage: its own commanded
        percent. Setpoint/cv_zone: how much of its allowed anticipation
        margin it is currently using.
        """
        if self.backend_kind == BACKEND_STAGE:
            return self.powers.get(self.actual_power, 0)
        if self.backend_kind == BACKEND_ELECTRIC_SETPOINT:
            return 100.0 if self._electric_claims_power() else 0.0
        if self.backend_kind in (BACKEND_SETPOINT, BACKEND_CV_ZONE):
            if not self.heating_permitted or self.fan == "off":
                return 0.0
            cap = self.values.get("anticipation_max") or 0
            return round(self._anticipation_boost / cap * 100, 1) if cap else 0.0
        return None

    @property
    def allocated_demand_percent(self):
        """demand_percent, reduced by what a higher-priority sibling in the
        same room is already delivering (fase 4c, see room.py's allocate()).
        Standalone, or without a priority set on any sibling, this is just
        demand_percent unchanged.
        """
        demand = self.demand_percent
        return self.room.allocate(self, demand) if self.room is not None else demand

    @property
    def house_allocated_demand_percent(self):
        """allocated_demand_percent as the house passes it on. Since 2026-12-22
        (Beslissing 10) House.allocate() no longer reduces it: boiler fairness
        between rooms is SAT's job, and house_priority only orders the Euroms'
        step-down on a full house connection (_power_capped_stage). Kept as its
        own property so the decision log and its callers stay unchanged.
        """
        demand = self.allocated_demand_percent
        house = self.hass.data.get(f"{DOMAIN}_house")
        return house.allocate(self.hass, self, demand) if house is not None else demand

    @callback
    def _changed(self, event):
        self.measurement.heater_reading(self.current)
        available = self.available
        latest = self.snapshot()
        if self._last_snapshot is not None and available and self._startup_ready and not self.power_learning:
            if self.backend_kind in (BACKEND_SETPOINT, BACKEND_ELECTRIC_SETPOINT):
                self.setpoint_backend.on_physical_change(self._last_snapshot, latest)
                self._adopt_hand_setpoint(self.setpoint_backend)
            elif self.backend_kind == BACKEND_CV_ZONE:
                self._cv_zone_physical_change(event)
                self._adopt_hand_setpoint(self.cv_zone_backend.backends.get(event.data.get("entity_id")))
            else:
                self.feedback.state_changed(self._last_snapshot, latest)
        self._last_snapshot = latest
        if available and not self._last_physical_available:
            self._resync = True
            self._eco_requested = False
            self._force_apply = self.power_control_enabled
            self.commanded = "unknown"
            self.log("Physical heater available: resynchronizing")
        if not available and self._last_physical_available:
            self.feedback.stop()
            self._cancel()
            self.commanded = "unknown"
            self.status = self.reason = "Waiting for physical heater"
            self.log("Physical heater unavailable")
        self._last_physical_available = available
        self._update_fault_notice()
        self._check_draw()
        if available and self._awaiting_fan is not None:
            actual = self.actual_power
            if actual == self._awaiting_fan:
                if actual != self._last_confirmed_fan:
                    self.log(f"Physical fan confirmed: {actual}")
                self._last_confirmed_fan = actual
                self._awaiting_fan = None
        if available and not self.power_control_enabled and not self.power_learning:
            # In passthrough the physical state is authoritative; do not echo it.
            if self.backend_kind != BACKEND_CV_ZONE:
                self._mirror_physical()
                self.hass.async_create_task(self.save())
            elif self._valve_was_set(event):
                new = event.data["new_state"]
                self._mirror_physical(new, mode=new.entity_id == self.physical.entity_id)
                self.hass.async_create_task(self.save())
        self.notify()
        if available and self.power_control_enabled and self._startup_ready and not self._reconciling:
            # Defer correction while classifying possible physical changes, so a
            # manual switch-on gets its grouping window before room-overshoot
            # safety can react to it. The heater's own overheat limit is a
            # device-protection safety, not a room one, so it still bypasses
            # the wait: self.current is the Eurom's own reading.
            safety_needed = (self.current is not None and
                             float(self.current) >= self.values["heater_limit"])
            if not self.feedback.pending or safety_needed or self.mode == "off":
                self.hass.async_create_task(self.evaluate())
            else:
                self._schedule_deferred()

    def _check_draw(self):
        """A heater that takes more without VCC asking (switched by hand, 1:1, back after a
        restart) counts in full: the others look at the limit at once. Without a P1 meter,
        or with a steady one, nothing else would tell them."""
        if self.backend_kind not in (BACKEND_STAGE, BACKEND_ELECTRIC_SETPOINT) or not self.values.get("power_high_watts"):
            return
        taking = (self.output_percent or 0) if self.available else 0
        rose, self._seen_draw = taking > self._seen_draw, taking
        asked = self.powers.get(self.commanded, 0) if self.backend_kind == BACKEND_STAGE else 0
        house = self.hass.data.get(f"{DOMAIN}_house")
        if rose and house is not None and (not self.power_control_enabled or taking > asked):
            self._nudge_power_peers()  # claims share one round

    def _schedule_deferred(self):
        """Re-evaluate once a pending physical change group must have ended."""
        if self._deferred_timer is not None:
            return
        self._deferred_timer = async_call_later(
            self.hass, self.values["feedback_delay"] + PENDING_GRACE_SECONDS + 0.5, self._on_deferred
        )

    @callback
    def _on_deferred(self, now):
        self._deferred_timer = None
        self.hass.async_create_task(self.evaluate())

    def _shares_room(self):
        return self.room is not None and len(self.room.members) > 1

    def _adopt_hand_setpoint(self, backend):
        """V27: a setpoint turned on a valve or CV thermostat itself, while VCC controls it,
        is a hand change for this device only - like a setpoint on the Eurom (feedback.py,
        apply_external). Before, VCC sent its own target straight back. Not in passthrough:
        there the mirror already follows the device."""
        override = getattr(backend, "manual_override", None)
        if not override or override[0] != "temperature":
            return
        backend.manual_override = None
        if not (self.power_control_enabled and self.physical_override_enabled):
            return
        try:
            value = float(override[1])
        except (TypeError, ValueError):
            return
        self.hass.async_create_task(self.hand_target(value))

    async def hand_target(self, value):
        if abs(value - self.target) < 0.05:
            return
        self.target = value
        self.deviating = self._shares_room()
        await self.save()
        self.log(f"Physical setpoint adopted: {value}" + ("; this device only, the room keeps its target" if self.deviating else ""))
        self.notify()
        await self.evaluate()

    @staticmethod
    def _valve_was_set(event):
        """Whether a valve's own mode, preset or target changed. Not one that just came back:
        it only has old news, and a new temperature reading is not a setting."""
        old, new = event.data.get("old_state"), event.data.get("new_state")
        gone = (STATE_UNAVAILABLE, STATE_UNKNOWN)
        if old is None or new is None or old.state in gone or new.state in gone:
            return False
        settings = lambda s: (s.state, s.attributes.get("temperature"), s.attributes.get("preset_mode"))  # noqa: E731
        return settings(old) != settings(new)

    def _mirror_physical(self, state=None, mode=True):
        if state is None:
            if not self.available:
                return
            state = self.physical
        if mode and state.state in ("off", "auto", "heat"):
            self.mode = public_mode(state.state)
        preset = state.attributes.get("preset_mode")
        if preset in ("comfort", "eco"):
            self.preset = preset
        # Manual power is VCC's own choice and is not mirrored: in passthrough the
        # Eurom's fan follows its firmware (Eco turns it off), and copying that
        # would leave a manual Off behind when VCC takes control again.
        target = state.attributes.get("temperature")
        if target is not None:
            self.target = float(target)
            room_target = self.room.target_without(self) if self.room is not None else None
            if room_target is None:
                # The room cannot tell yet (at startup the other members may not be loaded):
                # judge against the room target this device last followed, which is stored,
                # instead of forgetting a hand change across a restart.
                room_target = self.room_target if self.deviating else None
            self.deviating = room_target is not None and abs(self.target - room_target) >= 0.05
            if not self.deviating:
                self.room_target = self.target
        self.status = "1:1 passthrough"
        self.reason = "Physical heater state mirrored"

    @callback
    @callback
    def room_changed(self):
        """Control follows the room as the thermostat shows it."""
        self.notify()
        if self._startup_ready:
            self.hass.async_create_task(self.evaluate())

    def _on_timer(self, now):
        self._unsub_timer = None
        self.hass.async_create_task(self.evaluate())

    def log(self, message, level="basis", error=False):
        if not error and LEVELS[self.log_level] < LEVELS[level]:
            return
        if level == "debug" and not error:
            # Debug is not added to HA logbook or event stream.
            if message != self._last_debug:
                _LOGGER.debug("%s: %s", self.name, message)
                self._last_debug = message
            return
        if error:
            _LOGGER.error("%s: %s", self.name, message)
        elif level == "detail":
            _LOGGER.debug("%s: %s", self.name, message)
        else:
            _LOGGER.info("%s: %s", self.name, message)
        self.last_action = message
        self.hass.bus.async_fire("virtual_climate_controller_action", {"name": self.name, "source_entity_id": self.source, "message": message, "level": "error" if error else level})
        if self.hass.services.has_service("logbook", "log"):
            self.hass.async_create_task(self.hass.services.async_call("logbook", "log", {"name": self.name, "message": message}, blocking=False))
        self.notify()

    @property
    def _anticipation_boost(self):
        """How far above the virtual target to push the physical setpoint
        right now (setpoint/cv_zone backends only), so the device starts
        catching up before the room actually falls behind.

        Uses house_allocated_demand_percent, not the raw demand_percent: a
        higher-priority sibling in the same room (fase 4c) already covering
        the room reduces this (no longer other rooms, see House.allocate()).
        Without any priority set, the two are identical. A stage backend turns its own allocated share into a
        stage via the Executor the same way; demand_percent itself already
        comes from the room's shared, learned loss model when this device
        belongs to a room (see room.py); anticipation_max is the one fixed
        safety ceiling, never learned, so a bad or very early estimate can
        never push the setpoint further than the installer allowed.
        """
        demand = self.house_allocated_demand_percent
        if demand is None:
            return 0.0
        return max(0.0, min(1.0, demand / 100.0)) * self.values["anticipation_max"]

    async def _evaluate_electric(self, d):
        """Elektrische thermostaat (vloerverwarming): aan of uit binnen de huis- en ruimtegrens.

        Het vermogen op Hoog (W, door de gebruiker ingevuld) telt mee in de huisgrens, net als een
        kachel: past het niet, dan gaat hij uit. De preset houden we op manual, zodat het eigen
        schema van het apparaat niet vecht met VCC.
        """
        if self.power_learning:
            return  # de meting schakelt het apparaat zelf; VCC blijft er af
        self._desired(d)
        await self.setpoint_backend.sync_preset("manual")
        wants = self.heating_permitted and self.fan != "off" and d > 0
        high = float(self.values.get("power_high_watts") or 0.0)
        house_budget, room_budget, other_load = self._budgets()
        on = wants
        if wants and high > 0 and (house_budget is not None or room_budget is not None):
            margin = POWER_STEP_UP_MARGIN_W if other_load is not None else 0.0
            own = pl.claimed_watts(self._claimed_percent(self), high)
            on, _by_house = pl.electric_within_budgets(high, own, house_budget, room_budget, margin)
        was_on = self._electric_on
        self._electric_on = bool(on)
        # Een elektrische kachel die aan gaat, reserveert zijn Watt al in de huis- en ruimtegrens en
        # laat de Eurom's in dezelfde grenzen meteen opnieuw kijken. Zonder dit bleven de Eurom's op
        # hun oude toekenning staan: een ruimte kon zo boven zijn maximum uitkomen (gevonden in de
        # systeemtest, 2026-12-26: Zolder 8 kW bij een maximum van 6 kW).
        self.requested_watts = high if on else None
        if on and not was_on:
            self._nudge_power_peers()
        if not on:
            await self.setpoint_backend.apply(False, self.target)
            self.status = self.reason = self._off_why(d) or "Off for the power limit"
            return
        boost = self._anticipation_boost
        # Het apparaat accepteert alleen zijn eigen bereik (bijv. 7-25 °C): de voorsprong mag het
        # niet over de grens duwen, anders weigert het apparaat de opdracht.
        setpoint = self._clamp_to_device(self.target + boost)
        await self.setpoint_backend.apply(True, setpoint)
        self.status = self.reason = f"Electric heating on, setpoint {setpoint:.1f}"

    def _electric_claims_power(self):
        """Het relais van de elektrische thermostaat, zoals het apparaat zelf meldt (zie
        core/power_limit.electric_claims_power). Geen meter nodig: het volle Watt telt alleen
        op de momenten dat het relais echt aan staat."""
        physical = self.setpoint_backend.physical if self.setpoint_backend else None
        action = physical.attributes.get("hvac_action") if physical is not None else None
        if action is None and physical is not None and (not self.power_control_enabled or self.hold_active):
            return physical.state == "heat"  # VCC's own last command says nothing now
        pending = self.setpoint_backend.commands.get("hvac_mode") if self.setpoint_backend else None
        return pl.electric_claims_power(action, self._electric_on, pending is not None and pending.expected == "heat")

    def _clamp_to_device(self, value):
        physical = self.setpoint_backend.physical if self.setpoint_backend else None
        if physical is None:
            return value
        low = physical.attributes.get("min_temp")
        high = physical.attributes.get("max_temp")
        if high is not None:
            value = min(value, float(high))
        if low is not None:
            value = max(value, float(low))
        return value

    async def _evaluate_setpoint(self, d):
        if self.backend_kind == BACKEND_ELECTRIC_SETPOINT:
            await self._evaluate_electric(d)
            return
        """Setpoint backend: Heat/Off + target plus a learned anticipation boost.

        See docs/design/setpoint-thermostats.md and
        docs/design/cv-ketelsturing-opentherm.md. Hand-control/hold is later
        work, tracked there.
        """
        # Also informational: the room picture still shows how hard it's
        # calling for heat right now, from the same band thresholds the stage
        # backend uses to pick Low/Medium/High.
        self._desired(d)
        why = self._off_why(d)
        if why:
            await self.setpoint_backend.apply(False, self.target)
            self.status = self.reason = why
            return
        boost = self._anticipation_boost
        await self.setpoint_backend.apply(True, self.target + boost)
        self.status = self.reason = (f"Setpoint {self.target + boost:.1f} (target {self.target} + {boost:.1f} anticipation)"
                                     if boost else f"Setpoint {self.target} (no anticipation)")

    def _cv_zone_physical_change(self, event):
        """Attribute a state_changed event to the one valve it came from.

        `self.available`/`self.snapshot()` still only reflect the first
        valve (self.source); this only forwards manual-change detection per
        valve, which is all CvZoneBackend needs.
        """
        old_state, new_state = event.data.get("old_state"), event.data.get("new_state")
        if not old_state or not new_state:
            return
        entity_id = event.data["entity_id"]
        old = {"hvac_mode": old_state.state, "temperature": old_state.attributes.get("temperature")}
        new = {"hvac_mode": new_state.state, "temperature": new_state.attributes.get("temperature")}
        self.cv_zone_backend.on_physical_change(entity_id, old, new)

    async def _evaluate_cv_zone(self, d):
        """CV-zone backend: same Heat/Off + target plus anticipation boost to
        every valve (see _anticipation_boost and _evaluate_setpoint above).

        No master/slave selection: each valve is assumed to determine its
        own opening from the setpoint it is given. See
        docs/design/cv-ketelsturing-opentherm.md.
        """
        self._desired(d)
        why = self._off_why(d)
        if why:
            await self.cv_zone_backend.apply(False, self.target)
            self.status = self.reason = why
            return
        boost = self._anticipation_boost
        await self.cv_zone_backend.apply(True, self.target + boost)
        self.status = self.reason = (f"Setpoint {self.target + boost:.1f} (zone, target {self.target} + {boost:.1f} anticipation)"
                                     if boost else f"Setpoint {self.target} (zone, no anticipation)")

    def _off_why(self, d):
        """Why a thermostat or valve is not asked to heat, or None."""
        if not self.heating_permitted:
            return "Virtual HVAC off"
        if self.fan == "off":
            return "Off: manual stage is Off"
        return "Setpoint reached" if d <= 0 else None

    @property
    def heating_now(self):
        """Whether this device puts heat in its room right now (how much is unknown for
        a valve or thermostat: any state but off, unless it says it is not heating)."""
        if self.backend_kind == BACKEND_STAGE:
            return self.actual_power not in ("off", "unknown")
        if self.backend_kind == BACKEND_ELECTRIC_SETPOINT:
            return self._electric_claims_power()
        for entity_id in (self.zone_entities if self.backend_kind == BACKEND_CV_ZONE else [self.source]):
            state = self.hass.states.get(entity_id)
            if state is None or state.state in ("off", STATE_UNAVAILABLE, STATE_UNKNOWN):
                continue
            if state.attributes.get("hvac_action") in (None, "heating", "preheating"):
                return True
        return False

    def entity_shows_heating(self, entity_id):
        """What the panel calls "on" for a thermostat or valve: what it says it does
        (hvac_action), else whether it is set to Heat."""
        state = self.hass.states.get(entity_id)
        if state is None or state.state in ("off", STATE_UNAVAILABLE, STATE_UNKNOWN):
            return False
        action = state.attributes.get("hvac_action")
        return state.state == "heat" if action is None else action in ("heating", "preheating")

    def _desired(self, d):
        advice = band_advice(d, self.commanded, self.fan, BandSettings.from_values(self.values), self.powers)
        self.advice = advice
        return advice.stage

    @staticmethod
    def _order_key(device, priority_key):
        """One fixed place in the step-down order: priority, then entry id."""
        entry = getattr(device, "entry", None)
        tie = getattr(entry, "entry_id", None) or getattr(device, "order_id", None) or str(id(device))
        source = device.room_settings if priority_key in rs.ROOM_NUMBERS else device.values
        return (source.get(priority_key, 0) or 0, str(tie))

    @staticmethod
    def _claimed_percent(device):
        """What a stage device uses or has been told to use (0-100)."""
        from .house import House

        return House.claimed_percent(device)

    def _power_levels(self, device, high):
        """The watts of each stand a device can use, Off excluded: low, medium and high for a stage
        heater; only high for an electric thermostat (the same stands stage_within_budgets uses).
        A stage device without its own stand table is read with this controller's table."""
        if getattr(device, "backend_kind", None) == BACKEND_STAGE:
            powers = getattr(device, "powers", None) or self.powers
            return [pl.watts_for_stage(stage, powers, high) for stage in ("low", "medium", "high")]
        return [high]

    def _balanced_grant(self, devices, priority_key, budget_watts, margin=0.0, caps=None):
        """Load balancing (2026-12-24): what this heater may use within budget_watts, shared out in
        priority order by core/power_allocation.py's allocate_house_power. Each stage heater asks for
        the larger of what it claims now and what it requests now, so a higher priority heater's
        request is reserved before a lower one gets any of it. None when this heater is not in it.

        The share is handed out in whole stands (27 dec 2026): with 36 heaters that all want Low (660 W)
        and 21100 W free, 31 get Low and 5 stay off, instead of 36 getting 586 W each and none reaching
        Low. margin is the step-up margin the house grant needs (0 for a room grant, which has none).

        caps (28 dec 2026, see _room_caps): the most another heater can use in its room. The house
        budget never reserves more than that for it, so power a room limit keeps off stays
        available to other rooms. This heater itself is never capped here: it has its room grant.
        """
        members = self._power_heaters(devices)
        if not any(d is self for d in members):
            members.append(self)
        requests = [
            self._power_request(d, priority_key, margin, None if caps is None or d is self else caps.get(id(d)))
            for d in members
        ]
        return pl.granted_for(id(self), requests, budget_watts)

    def _power_heaters(self, devices):
        """The devices that share a power limit: electric heaters with a configured power on High."""
        return [
            d for d in devices
            if (d is self or getattr(d, "backend_kind", None) in (BACKEND_STAGE, BACKEND_ELECTRIC_SETPOINT))
            and (getattr(d, "values", None) or {}).get("power_high_watts")
        ]

    def _power_request(self, device, priority_key, margin, cap=None):
        """One device's line for granted_for: (key, priority, claimed, requested, levels)."""
        high = float(device.values.get("power_high_watts") or 0.0)
        claimed = pl.claimed_watts(self._claimed_percent(device), high)
        # Operated by hand on the device, or left to itself: VCC cannot step it down, so what it
        # draws comes off the top. Sharing it like the others let them keep power that was not there,
        # and the house went over its maximum.
        if getattr(device, "hold_active", False) or getattr(device, "power_control_enabled", True) is False:
            return (id(device), float("-inf"), claimed, claimed, [0.0, claimed] if claimed > 0 else [0.0])
        wanted = float(getattr(device, "requested_watts", None) or 0.0)
        watts = self._power_levels(device, high)
        if cap is not None:
            # What it draws now stays reserved until it has stepped down.
            watts = [w for w in watts if w <= max(cap, claimed) + 1e-9]
            wanted = min(wanted, max(watts, default=0.0))
        # De aanvraag in dezelfde kosten als de stappen (met de opschakelmarge), anders past geen stap.
        requested = pl.requested_cost(claimed, wanted, margin)
        # Only the priority number: equal priorities share the budget fairly (keuze 2,
        # core/power_allocation.py). The entry-id tie-break no longer decides who gets power first.
        priority = self._order_key(device, priority_key)[0]
        return (id(device), priority, claimed, requested, pl.stage_levels(watts, claimed, margin))

    def _room_caps(self, devices):
        """What each heater's room maximum leaves it, by id(device): the room's maximum shared out
        over what every heater in that room asks for. Heaters in a room without a maximum are
        left out."""
        caps = {}
        rooms = set()
        for device in self._power_heaters(devices):
            room = getattr(device, "room", None)
            if room is None or room.max_power_watts is None or id(room) in rooms:
                continue
            rooms.add(id(room))
            lines = [self._power_request(d, "room_priority", 0.0) for d in self._power_heaters(room.members)]
            requests = [(key, order, max(claimed, requested), levels) for key, order, claimed, requested, levels in lines]
            caps.update(allocate_house_power(requests, room.max_power_watts))
        return caps

    def _nudge_power_peers(self):
        """A stage device that just claimed more power makes the other stage
        devices check the power limit at once, instead of at their own next
        evaluation (which in band control can be minutes away).

        Claims that come in while such a round runs share one follow-up round. With
        every claim nudging all others, 72 heaters took thousands of decisions after
        a start (28 Dec), which a Raspberry Pi would feel for minutes."""
        if not (self.values.get("power_high_watts") or None):
            return
        waiting = self.hass.data.get(NUDGE_KEY)
        if waiting is not None:
            waiting.add(self)
            return
        self.hass.data[NUDGE_KEY] = {self}
        # Not eagerly: run inside this event, each nudge nudged the others again.
        self.hass.async_create_task(_nudge_rounds(self.hass), eager_start=False)

    async def _sync_comfort(self, power):
        """The Eurom command itself lives in StageBackend (eurom.py), which does not know its peers.
        Here, in the coordinator, a stage heater that just claimed more power makes the others check
        the limit at once."""
        if self.backend_kind != BACKEND_STAGE:
            return await super()._sync_comfort(power)
        claimed_before = self.powers.get(self.commanded, 0)
        await super()._sync_comfort(power)
        if self.powers.get(power, 0) > claimed_before:
            self._nudge_power_peers()

    def _budgets(self):
        """(huis-toekenning, ruimte-toekenning, andere belasting) van deze kachel, nu. None = geen grens."""
        house = self.hass.data.get(f"{DOMAIN}_house")
        house_budget = None
        other_load = None
        if house is not None and house.max_power_watts is not None:
            # Stap 6b: with a fresh P1 reading the rest of the house counts too (an oven,
            # a charging car); without one, only the heaters, as before.
            other_load = house.other_load_watts(self.hass) if hasattr(house, "other_load_watts") else None
            devices = list(self.hass.data.get(DOMAIN, {}).values())
            house_budget = self._balanced_grant(
                devices, "house_priority",
                max(0.0, house.limit_watts - (other_load or 0.0)),
                margin=POWER_STEP_UP_MARGIN_W if other_load is not None else 0.0,
                caps=self._room_caps(devices),
            )
        room_budget = None
        room_max = self.room.max_power_watts if self.room is not None else None
        if room_max is not None:
            room_budget = self._balanced_grant(self.room.members, "room_priority", room_max)
        return house_budget, room_budget, other_load

    def _refresh_allowance(self):
        """Het 'mag nu max' voor het paneel, ook als deze kachel uit staat en niets vraagt: de
        toekenning hangt niet af van de eigen vraag. Wordt bij elke evaluatie bijgewerkt."""
        high_watts = self.values.get("power_high_watts") or None
        if self.backend_kind != BACKEND_STAGE or high_watts is None:
            self._set_allowance(None)
            return
        house_budget, room_budget, _ = self._budgets()
        self._set_allowance(pl.allowance(house_budget, room_budget))

    def _power_capped_stage(self, desired):
        """Stap 3 (Huis-energie, zie docs/design/cv-ketelsturing-opentherm.md's
        Beslissing 10): downgrade de gevraagde stand als dit de huis-brede
        stroombegrenzing zou overschrijden. Volledig inactief (geeft `desired`
        ongewijzigd terug) tenzij dit apparaat's `power_high_watts` en minstens
        een van `House.max_power_watts`/dit apparaat's ruimte's
        `Room.max_power_watts` ingesteld zijn - alle drie zijn standaard None.
        Beide grenzen (huis en ruimte-groep/zekering) gelden tegelijk: de
        strengste wint.

        Zelfde patroon als Room.allocate()/House.allocate(): telt wat
        hoger-geprioriteerde siblings al leveren (`output_percent`, gemeten en
        stabiel) mee als al bezet vermogen, nooit hun eigen, mogelijk nog
        gelijktijdig in-flight beslissing - dat voorkomt een race tussen
        onafhankelijk evaluerende controllers.
        """
        # Ties: equal priority (the default 0 for everyone) used to mean "skip
        # each other", so two heaters at priority 0 both saw the whole budget and
        # could go to High together - over the limit. Equal priorities now share
        # the budget fairly in core/power_allocation.py (keuze 2, 2026-12-26), so
        # no heater can take the whole budget from another at the same priority.
        # Found in the pre-beta review (2026-12-23).
        # A device also claims what it has commanded but not yet confirmed
        # (max of commanded and reported), so a just-sent High is reserved and
        # two devices deciding at nearly the same moment cannot both take it.
        # 0 (the default, see const.py) means "not set" for power_high_watts/
        # room_max_power_watts - a NumberEntity cannot be literally blank, so 0 is
        # the same "no limit yet" sentinel as None everywhere a UI value is read here.
        limit = None
        self._limit_checked = True
        high_watts = self.values.get("power_high_watts") or None
        if high_watts is None:
            self._set_power_limit(limit)
            return desired

        # Load balancing (2026-12-24): what this heater asks for now is reserved, and the budget
        # is shared out in priority order (see _balanced_grant). Lower priority heaters no longer
        # take power a higher priority heater is about to need.
        self.requested_watts = stage_percent(desired, self.powers) / 100.0 * high_watts
        house_budget, room_budget, other_load = self._budgets()

        if house_budget is None and room_budget is None:
            self._set_allowance(None)
            self._set_power_limit(limit)
            return desired
        self._set_allowance(pl.allowance(house_budget, room_budget))

        # Stepping up on a measured connection needs some room to spare (P1 noise, a heater
        # that uses a bit more than its label); stepping down never waits. The rules themselves
        # live in core/power_limit.py.
        own_watts = pl.claimed_watts(self._claimed_percent(self), high_watts)
        margin = POWER_STEP_UP_MARGIN_W if other_load is not None else 0.0
        chosen, by_house = pl.stage_within_budgets(
            desired, self.powers, high_watts, own_watts, house_budget, room_budget, margin)
        if chosen != desired:
            limit = {
                "by": "house" if by_house else "room",
                "desired": desired,
                "stage": chosen,
                "budget_watts": round(house_budget if by_house else room_budget),
                "other_load_watts": round(other_load) if other_load is not None else None,
            }
        self._set_power_limit(limit)
        return chosen

    def _set_allowance(self, watts):
        """Zet het 'mag nu max' voor het paneel, en meldt het als het verandert: anders ziet de ruimte-pagina
        een nieuw maximum pas bij een latere ronde (zelfde reden als _set_power_limit)."""
        if watts != self.allowance_watts:
            self.allowance_watts = watts
            self.notify()

    def _set_power_limit(self, limit):
        """Zet de reden van de stroomlimiet, en meldt het aan het paneel als die verandert. Een
        limiet die de stand vasthoudt, verandert de stand niet, dus komt er dan geen andere melding:
        zonder dit zou de oranje rand pas bij een latere ronde verschijnen (zie buffer F)."""
        if limit != self.power_limit:
            self.power_limit = limit
            self.notify()

    def estimated_watts(self):
        """Het vermogen dat de kachel nu gebruikt, voor de schatting van het verbruik: de stand (Low, Medium,
        High) of, voor een vloerthermostaat, zijn Vermogen op Hoog als het relais aan staat."""
        if not self.available:
            return 0.0
        high = float(self.values.get("power_high_watts") or 0.0)
        if high <= 0:
            return 0.0
        if self.backend_kind == BACKEND_STAGE:
            stand = self.actual_power
            return pl.watts_for_stage(stand, self.powers, high) if stand in ("low", "medium", "high") else 0.0
        if self.backend_kind == BACKEND_ELECTRIC_SETPOINT:
            return high if self._electric_claims_power() else 0.0
        return 0.0

    @property
    def has_room_sensor(self) -> bool:
        """Whether a real room sensor gives the room temperature now, not the heater."""
        members = self.room.members if self.room is not None else [self]
        source = next((member for member in members if member.measurement.group), self)
        return source.measurement.room_source == "sensor_group"

    async def evaluate(self):
        # Het verbruik van de vorige stand loopt tot nu toe door; de nieuwe stand geldt vanaf nu.
        self.energy.update(time.monotonic(), self.estimated_watts(), dt_util.now().date())
        self.requested_watts = None
        self._refresh_allowance()
        if self.power_learning:
            return  # de meting bestuurt het apparaat zelf; de regelaar blijft er af
        if not self._startup_ready:
            self.status = "Waiting for Home Assistant startup"
            self.notify()
            return
        if self.feedback.pending and self.mode != "off" and (
            self.delta is None or self.delta > -self.values["max_overshoot"]
        ):
            self.log("Evaluation deferred: physical change group pending", "detail")
            self._schedule_deferred()
            return
        async with self._lock:
            self._cancel(clear=False)
            if not self.available:
                self._set_power_limit(None)
                self.status = self.reason = "Waiting for physical heater"
                self.notify()
                return
            if self._reconciling:
                return
            self._reconciling = True
            self._limit_checked = False
            try:
                if (self.backend_kind == BACKEND_STAGE and self.power_control_enabled and self.current is None
                        and not self.has_room_sensor and not self.hold_active):
                    # The heater is there but gives no temperature and no room sensor does either:
                    # there is nothing to regulate on, so it must not keep heating.
                    await self._apply_off("No temperature from the heater or a room sensor")
                    return
                d = self.delta
                if d is None:
                    self.status = "Waiting for temperature"
                    self.notify()
                    return
                if self.backend_kind in (BACKEND_SETPOINT, BACKEND_ELECTRIC_SETPOINT, BACKEND_CV_ZONE) and not self.power_control_enabled:
                    # 1:1 passthrough: the valve or thermostat decides itself; VCC only
                    # forwards what the user asks (set_target, set_hvac). Sending VCC's own
                    # target here (plus margin, or a low setpoint for off) would be read
                    # back by the passthrough mirror as the device's own new target and
                    # shared with the room: the room target then walked away on its own.
                    self.status = "1:1 passthrough"
                    return
                if self.backend_kind in (BACKEND_SETPOINT, BACKEND_ELECTRIC_SETPOINT):
                    await self._evaluate_setpoint(d)
                    return
                if self.backend_kind == BACKEND_CV_ZONE:
                    await self._evaluate_cv_zone(d)
                    return
                # In passthrough: never reconcile modes/presets/fan/setpoint.
                # Only the overshoot safety may override the physical heater.
                if not self.power_control_enabled:
                    if self.current is not None and float(self.current) >= self.target + self.values["max_overshoot"]:
                        await self._apply_off("Overshoot safety in passthrough")
                    else:
                        self.status = "1:1 passthrough"
                    return
                # The Eurom reading runs ahead of the room while heating, so a
                # hard limit on that reading guards the heater itself. This
                # comes before everything else, including hand control: it
                # protects the device, not the room, and does not depend on
                # who is asking for power.
                if self.current is not None and float(self.current) >= self.values["heater_limit"]:
                    await self._apply_off(f"Heater reading {self.current} at the limit {self.values['heater_limit']} C")
                    return
                if self.hold_active:
                    # Someone operates the Eurom by hand: follow it, do not fight it.
                    # The room-overshoot safety below is for VCC's own automatic
                    # control; in hand control the person regulates the room
                    # themselves, so it is skipped here.
                    self._cancel()
                    self.status = self.reason = f"Hand control on the Eurom until {dt_util.as_local(self.hold_until):%H:%M}"
                    self.notify()
                    return
                # Room-overshoot safety: only relevant while the Eurom is
                # actually asking for power (fan stage not off). An idle
                # heater that is merely "on" cannot overshoot the room.
                if d <= -self.values["max_overshoot"] and self.actual_power not in ("off", "unknown"):
                    await self._apply_off(f"Overshoot safety: room {self.target - d:.1f} >= {self.target} + {self.values['max_overshoot']} C")
                    return
                if self.learning_active:
                    await self._run_learning()
                    return
                if not self.heating_permitted:
                    await self._apply_off("Virtual HVAC off / heating not permitted")
                    return
                if self.preset == "eco":
                    self._cancel()
                    await self._sync_eco()
                    return
                if d <= 0 or self.fan == "off":
                    await self._apply_off("Off: manual stage is Off" if self.fan == "off"
                                          else "Setpoint reached or virtual fan Off")
                    return
                # Virtual setpoint is internal only; never send it in power-control mode.
                desired = self._desired(d)
                power_limited = False
                if self.backend_kind == BACKEND_STAGE:
                    capped = self._power_capped_stage(desired)
                    power_limited = capped != desired
                    desired = capped
                self.update_decision(desired)
                self.log(f"Evaluate delta={d:+.2f}, mode={self.mode}, fan={self.fan}, current={self.commanded}, desired={desired}", "debug")
                if desired == "off":
                    await self._apply_off("Off for the power limit" if power_limited
                                          else "Below restart hysteresis threshold")
                    return
                if desired == self.commanded and not self._resync and not self._force_apply:
                    if self.actual_power == desired:
                        self._cancel()
                        self.status = f"Holding {desired}"
                        return
                    # Physical fan drift: request a new stable candidate.
                    self.log(f"Physical fan drift: expected {desired}, reported {self.actual_power}", "detail")
                now = dt_util.utcnow()
                # Stepping down for the power limit does not wait for a stable
                # demand: the connection is over its limit now.
                # After a start VCC has sent nothing yet: then what the heater does counts.
                running = stage_percent(self.actual_power if self.commanded == "unknown" else self.commanded, self.powers)
                step_down = power_limited and stage_percent(desired, self.powers) < running
                if step_down and self.pending != desired:
                    self.log(f"Power limit: stepping down to {desired} at once", "detail")
                if self.pending != desired or self.deadline is None:
                    self.pending = desired
                    self.deadline = now if (self._force_apply or step_down) else now + timedelta(seconds=self.values["delay"])
                    self.log(f"Waiting for {desired}: delta {d:+.2f} C; delay {self.values['delay']:.0f} s", "detail")
                if now >= self.deadline:
                    self.pending = self.deadline = None
                    await self._sync_comfort(desired)
                    self._resync = False
                    self.log(f"Requested {desired}; delta {d:+.2f} C (await physical feedback)")
                    return
                self.status = f"Waiting for {desired}"
                self.reason = f"Stable demand required for {self.values['delay']:.0f} s"
                self._unsub_timer = async_call_later(self.hass, max(0.05, (self.deadline - now).total_seconds()), self._on_timer)
            except Exception as exc:
                self.status = "Command failed"
                self.reason = str(exc)
                self._resync = True
                self.log(f"Synchronization failed: {exc}", error=True)
                # Retry only after a delay; never hammer an unavailable device.
                self._unsub_timer = async_call_later(self.hass, 30, self._on_timer)
            finally:
                # A heater that asked for nothing is not held back by the limit: without this
                # a satisfied heater stayed marked as waiting its turn.
                if not self._limit_checked:
                    self._set_power_limit(None)
                self._reconciling = False
                self.notify()

    async def apply_external(self, field, value, defer_evaluate=False):
        if field == "temperature":
            try:
                target = float(value)
            except (TypeError, ValueError):
                return
            if abs(target - self.target) < 0.05:
                return
            self.target = target
            self.deviating = self._shares_room()
            await self.save()
            self.log(f"Physical setpoint adopted: {target}; preserving {self.preset} preset"
                     + ("; this device only, the room keeps its target" if self.deviating else ""))
            # In Comfort a setpoint change can put Eurom in AUTO; restore fan.
            if self.preset == "comfort" and self.mode != "off":
                self._force_apply = True
                self._resync = True
            if not defer_evaluate:
                await self.evaluate()
        elif field == "fan_mode" and value in ("auto", "off", "low", "medium", "high"):
            if value == self.fan:
                return
            self.fan = value
            self._fan_from_device = value != "auto"
            self._update_fan_expiry()
            await self.save()
            self.log(f"Physical fan override adopted: {value}")
            if not defer_evaluate:
                await self.evaluate()
        elif field == "power_on":
            # Switched on at the device during hand control: the thermostat follows.
            if self.mode == "off":
                self.mode = self._mode_before_off or "auto"
                self._external_off_latched = False
                await self.save()
                self.log(f"Heater switched on at the device; virtual HVAC -> {self.mode}")
                self.notify()
        elif field == "hvac_mode" and value == "off":
            # Only explicit external OFF may change the virtual HVAC mode.
            # Physical HEAT/AUTO are not mapped to virtual HEAT/AUTO.
            if self.mode == "off":
                return
            self._mode_before_off = self.mode
            self.mode = "off"
            self._external_off_latched = True
            self._cancel()
            await self.save()
            self.log("Physical heater switched off externally; virtual HVAC -> off")
            self.notify()

    async def set_keep_learning(self, enabled):
        """Keep learning (default) or freeze what was learned; frozen values are still used."""
        await self.set_room_setting("keep_learning", bool(enabled))  # one learner per room

    async def set_physical_override(self, enabled):
        self.physical_override_enabled = bool(enabled)
        if not enabled:
            self.feedback.cancel_external()
        await self.save()
        self.log(f"Physical Setpoint Override Enabled -> {enabled}")
        self.notify()

    async def set_climate_request(self, *, hvac_mode=None, temperature=None, _from_room=False):
        """Apply a combined standard climate request as one virtual state change.

        Public HVAC state is never derived from the physical Eurom. Internal
        Comfort power selection remains the same for public Heat and Auto.
        """
        if temperature is None and hvac_mode is None:
            return
        if hvac_mode is not None:
            hvac_mode = public_mode(hvac_mode)
        switched = hvac_mode is not None and hvac_mode != self.mode
        retargeted = temperature is not None and abs(float(temperature) - self.target) >= 0.05
        if hvac_mode is not None:
            self.feedback.cancel_external()
            self.mode = hvac_mode
            self._external_off_latched = False
            self._resync = True
            if switched:
                # A scheduler sends the mode with every target; only a real
                # switch resets a manual stage chosen on the card.
                self._mode_requested(hvac_mode)
        if temperature is not None:
            self.target = float(temperature)
            self.deviating = False
            self.room_target = self.target
        if switched or retargeted:
            # Smart Heating Control resends its schedule periodically even
            # when nothing changed; an identical repeat must not end hand
            # control every time, or manual power on the Eurom can never
            # hold while SHC is in Auto.
            self.end_hold("thermostat request")
        self._cancel()
        await self.save()
        self.log(f"Virtual climate request: HVAC={self.mode}, target={self.target}")
        self.notify()
        wanted = self.target  # a device that reports back at once would overwrite it with its old one
        if not self.power_control_enabled:
            if hvac_mode is not None:
                await self._forward_passthrough("set_hvac_mode", hvac_mode=device_mode(hvac_mode))
            if temperature is not None:
                self.target = wanted
                await self._forward_passthrough("set_temperature", temperature=wanted)
        else:
            await self.evaluate()
        if temperature is not None and self.room is not None and not _from_room:
            await self.room.broadcast_target(self, wanted)

    async def set_mode(self, value):
        value = public_mode(value)
        self.feedback.cancel_external()
        self.mode = value
        self._external_off_latched = False
        self._resync = True
        self._mode_requested(value)
        self.end_hold("thermostat mode")
        self._cancel()
        await self.save()
        self.log(f"Virtual HVAC -> {value}")
        self.notify()
        if not self.power_control_enabled:
            await self._forward_passthrough("set_hvac_mode", hvac_mode=device_mode(value))
        else:
            await self.evaluate()

    async def set_preset(self, value):
        if value not in ("eco", "comfort"):
            raise ValueError(value)
        self.preset = value
        self._resync = True
        self.commanded = "unknown"
        self._eco_requested = False
        self._force_apply = self.power_control_enabled
        self._cancel()
        await self.save()
        self.log(f"Virtual preset -> {value}")
        if not self.power_control_enabled:
            await self._forward_passthrough("set_preset_mode", preset_mode=value)
        else:
            await self.evaluate()

    async def set_fan(self, value):
        if value not in MANUAL_POWERS:
            raise ValueError(value)
        if value == "off" and not self.power_control_enabled and self.backend_kind != BACKEND_STAGE:
            raise HomeAssistantError("The device decides for itself (1:1 passthrough)")
        self.fan = value
        self._fan_from_device = False
        self._update_fan_expiry()
        self.end_hold("manual power")
        self._cancel()
        await self.save()
        self.log(f"Virtual fan -> {value}")
        if not self.power_control_enabled and self.backend_kind == BACKEND_STAGE:
            await self._forward_passthrough("set_fan_mode", fan_mode=value)
        else:
            await self.evaluate()

    def _mode_requested(self, value):
        """Auto hands everything back to VCC: no manual stage, no hand control.

        The mode itself is only ever changed by the user or SHC; a manual
        stage or hand control never switches Auto to Heat.
        """
        if value == "auto":
            self._clear_manual_stage()
            self.end_hold("Auto selected")

    def _clear_manual_stage(self):
        self._fan_from_device = False
        if self.fan != "auto":
            self.fan = "auto"
            self._cancel_fan_expiry()
            self.fan_expires = None

    def start_hold(self, reason, seconds=None):
        """Hand control on the Eurom: VCC follows the device for the manual expiry time.

        With seconds it is a short settle pause instead (a setpoint turned on
        the Eurom): VCC lets the dial and the firmware settle, then regulates.
        """
        if seconds is None:
            seconds = (self.values.get("manual_expiry", 0) or 120) * 60
        self._cancel_hold_timer()
        self.hold_until = dt_util.utcnow() + timedelta(seconds=seconds)
        self._hold_timer = async_call_later(self.hass, seconds, self._on_hold_expired)
        if seconds < 60:
            self.log(f"{reason[:1].upper()}{reason[1:]}: VCC waits {seconds:.0f} s, then regulates to {self.target}")
        else:
            self.log(f"Hand control on the heater ({reason}); VCC follows the device until "
                     f"{dt_util.as_local(self.hold_until):%H:%M}")
        self.notify()
        if self.output_percent:
            self._nudge_power_peers()  # from now on the others cannot count on VCC stepping it down

    def end_hold(self, reason):
        if self.hold_until is None:
            return
        self._cancel_hold_timer()
        self.hold_until = None
        self._resync = True
        self._force_apply = True
        if self._fan_from_device:
            # The stage set by hand on the Eurom belonged to hand control.
            self._clear_manual_stage()
        self.log(f"Hand control ended ({reason}); VCC regulates again")
        self.notify()

    def _cancel_hold_timer(self):
        if self._hold_timer:
            self._hold_timer()
            self._hold_timer = None

    @callback
    def _on_hold_expired(self, now):
        self._hold_timer = None
        self.end_hold("time passed")
        self.hass.async_create_task(self.evaluate())

    def _update_fan_expiry(self):
        """A manual power stage is temporary: it falls back to automatic."""
        self._cancel_fan_expiry()
        minutes = self.values.get("manual_expiry", 0)
        if self.fan == "auto" or not minutes or not self.power_control_enabled:
            self.fan_expires = None
            return
        self._schedule_fan_expiry(dt_util.utcnow() + timedelta(minutes=minutes))

    def _schedule_fan_expiry(self, when):
        self._cancel_fan_expiry()
        self.fan_expires = when
        delay = max(0.05, (when - dt_util.utcnow()).total_seconds())
        self._fan_expiry_timer = async_call_later(self.hass, delay, self._on_fan_expired)

    def _cancel_fan_expiry(self):
        if self._fan_expiry_timer:
            self._fan_expiry_timer()
            self._fan_expiry_timer = None

    @callback
    def _on_fan_expired(self, now):
        self._fan_expiry_timer = None
        self.fan_expires = None
        if self.fan == "auto":
            return
        self.log(f"Manual power {self.fan} expired; back to automatic")
        self.hass.async_create_task(self._expire_fan())

    async def _expire_fan(self):
        self.fan = "auto"
        self._fan_from_device = False
        self._cancel()
        await self.save()
        self.notify()
        await self.evaluate()

    async def set_operating_mode(self, value):
        """Band (custom power), Eco of the Eurom, or 1:1 passthrough."""
        if value not in OPERATING_MODES:
            raise ValueError(value)
        if value == self.operating_mode:
            return
        if value == "passthrough":
            await self.set_power_control(False)
            return
        if not self.power_control_enabled:
            await self.set_power_control(True)
        if value in ("learning", "band") and self.strategy != value:
            await self.set_room_setting("strategy", value)  # one strategy per room
            self.log(f"Strategy -> {value}")
        wanted = "eco" if value == "eco" else "comfort"
        if self.preset != wanted:
            await self.set_preset(wanted)
        else:
            self.notify()
            await self.evaluate()

    async def set_target(self, value, _from_room=False):
        self.target = float(value)
        self.deviating = False
        self.room_target = self.target
        self._cancel()
        await self.save()
        self.notify()
        if not self.power_control_enabled:
            await self._forward_passthrough("set_temperature", temperature=self.target)
        else:
            await self.evaluate()
        if self.room is not None and not _from_room:
            await self.room.broadcast_target(self, self.target)

    async def set_value(self, key, value):
        if key in rs.ROOM_NUMBERS:
            await self.set_room_setting(key, value)  # kept by the room, see room_settings.py
            return
        new = dict(self.values)
        new[key] = float(value)
        if new["high"] <= new["medium"]:
            raise ValueError("High threshold must exceed medium threshold")
        if not 0 < new["power_low"] < new["power_medium"] < 100:
            raise ValueError("Power on Low must be below power on Medium, and both below High (100 %)")
        self.values = new
        await self.save()
        self.log(f"Setting {key} -> {value}; reevaluation queued", "detail")
        self.notify()
        # Safety-related changes bypass debounce; never defer required OFF.
        if key == "max_overshoot" and self.delta is not None and self.delta <= -self.values["max_overshoot"]:
            await self.evaluate()
            return
        if key == "feedback_delay":
            return  # Affects future monitor windows; does not restart active ones.
        if key in TUNING:
            self.apply_tuning()
            self.update_decision()
            return
        if key == "intervention":
            self.executor = self.executor.__class__(powers=self.powers)
            self.advisor.slow = 0.0
            self._resync = True
        if key == "manual_expiry":
            self._update_fan_expiry()
            await self.save()
            return
        if self._settings_timer:
            self._settings_timer()
        self._settings_timer = async_call_later(self.hass, 1.5, self._settings_due)

    @callback
    def _settings_due(self, now):
        self._settings_timer = None
        self.log("Settings settled: recalculating desired power", "detail")
        self.hass.async_create_task(self.evaluate())

    async def set_power_control(self, enabled):
        enabled = bool(enabled)
        if self.power_control_enabled == enabled:
            return
        self.power_control_enabled = enabled
        self.feedback.stop()
        self._cancel()
        self._eco_requested = False
        self._resync = True
        self.commanded = "unknown"
        self._force_apply = enabled
        self._awaiting_fan = None
        if not enabled:
            # A thermostat or valve on its own cannot be held off: drop a manual Off.
            if self.backend_kind != BACKEND_STAGE:
                self._clear_manual_stage()
            self._mirror_physical()
        self._update_fan_expiry()
        await self.save()
        self.log(f"Power Control Enabled -> {enabled}")
        if enabled:
            await self.evaluate()
        self.notify()

    async def set_log_level(self, value):
        if value not in LEVELS:
            raise ValueError(value)
        self.log_level = value
        await self.save()
        self.log(f"Logging level -> {value}")
        self.notify()
