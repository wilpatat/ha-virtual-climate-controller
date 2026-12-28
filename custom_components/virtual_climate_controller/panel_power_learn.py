"""Paneel-commando's voor het vermogen leren (power_learn.py): starten, schakelen, de stand opvragen, stoppen.

Gebruikt door de losse testpagina "VCC vermogentest" (frontend/vcc-power-test.js).

Twee varianten, beide voor elektrische apparaten (de elektrische kachels en de vloerthermostaat):
- automatisch: VCC schakelt het apparaat zelf in cycli aan en uit (aantal en duur kiest de gebruiker);
- handmatig: de gebruiker zet het apparaat met de knoppen aan of uit, de wizard meet alleen mee.

Het apparaat moet op Uit staan, zodat de regelaar van VCC er niet tussendoor komt. Na de meting
staat het apparaat weer uit. De uitkomst past VCC nergens zelf toe; de gebruiker kiest dat op de pagina.
Tijdens de meting wordt de P1-reeks vastgelegd (voor de grafiek) en elke schakeling (voor de tijdlijn).
"""
from __future__ import annotations

import asyncio
import logging
import math
import time
from dataclasses import asdict

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.storage import Store

from . import power_learn as pl
from .const import BACKEND_ELECTRIC_SETPOINT, BACKEND_STAGE, DOMAIN
from .house import async_get_house
from .panel_data import display_name, room_area

WS_START = f"{DOMAIN}/panel/power_learn/start"
WS_SWITCH = f"{DOMAIN}/panel/power_learn/switch"
WS_STATUS = f"{DOMAIN}/panel/power_learn/status"
WS_STOP = f"{DOMAIN}/panel/power_learn/stop"
WS_DEVICES = f"{DOMAIN}/panel/power_learn/devices"
# Eigen sleutel in hass.data, naast de controllers (die staan onder DOMAIN per entry).
STORE_KEY = f"{DOMAIN}_power_learn"
AUTO, MANUAL = "auto", "manual"
MAX_POINTS = 5000  # een grens voor de grafiek; bij 5 seconden per meting is dat ruim 7 uur


_LOGGER = logging.getLogger(__name__)
# Wat na een meting terug moet, staat ook op schijf: herstart Home Assistant midden in een meting,
# dan bleven de kachels anders staan zoals de meting ze zette.
RECOVERY_KEY = f"{DOMAIN}.power_test_recovery"
_RECOVERING = f"{DOMAIN}_power_recovering"
RECOVERY_WAIT_S = 300  # zo lang wachten we na de start op een apparaat dat er nog niet is
RECOVERY_RETRY_S = 10


def _recovery(hass: HomeAssistant) -> Store:
    return hass.data.setdefault(f"{DOMAIN}_power_recovery_store", Store(hass, 1, RECOVERY_KEY))


async def _remember(hass: HomeAssistant, entry: dict) -> None:
    data = await _recovery(hass).async_load() or {}
    data[entry["entry_id"]] = {key: entry.get(key) for key in ("prev_mode", "snapshot", "restore_step", "prev_setpoint")}
    await _recovery(hass).async_save(data)


async def _forget(hass: HomeAssistant, entry_id: str) -> None:
    data = await _recovery(hass).async_load() or {}
    if data.pop(entry_id, None) is not None:
        await _recovery(hass).async_save(data)


async def _available(hass: HomeAssistant, entity_id: str) -> bool:
    for _ in range(RECOVERY_WAIT_S // RECOVERY_RETRY_S):
        state = hass.states.get(entity_id)
        if state is not None and state.state not in ("unavailable", "unknown"):
            return True
        await asyncio.sleep(RECOVERY_RETRY_S)
    return False


async def _recover(hass: HomeAssistant) -> None:
    """Na een herstart midden in een meting: het apparaat uit, en zijn eigen doel en alle standen terug."""
    hass.data[_RECOVERING] = True
    try:
        for entry_id, saved in list((await _recovery(hass).async_load() or {}).items()):
            ctrl = _ctrl(hass, entry_id)
            if ctrl is None:
                if hass.config_entries.async_get_entry(entry_id) is not None:
                    continue  # nog niet geladen: bij de volgende start opnieuw
                saved = {**saved, "prev_mode": None}  # apparaat verwijderd: alleen de andere kachels
            elif not await _available(hass, ctrl.source):
                _LOGGER.warning("Power test interrupted by a restart: %s is unavailable, check it", ctrl.source)
                continue
            try:
                if ctrl is not None:
                    await _set_device(hass, ctrl, False, None)
                    await _restore_target(hass, ctrl, dict(saved))
                await _restore_mode(hass, ctrl, dict(saved))
            except Exception:  # noqa: BLE001 - bij de volgende start opnieuw
                _LOGGER.exception("Could not restore the heaters after an interrupted power test")
                continue
            _LOGGER.warning("Power test interrupted by a restart: heaters put back as they were")
            await _forget(hass, entry_id)
    finally:
        hass.data[_RECOVERING] = False


def _store(hass: HomeAssistant) -> dict:
    return hass.data.setdefault(STORE_KEY, {})


def _ctrl(hass: HomeAssistant, entry_id: str):
    return hass.data.get(DOMAIN, {}).get(entry_id)


def _public(entry: dict) -> dict:
    # Alleen wat de pagina nodig heeft: geen taak, geen functies, geen interne tijd.
    return {k: v for k, v in entry.items() if k not in ("task", "control", "switch", "t0")}


def _running(entry: dict | None) -> bool:
    task = entry.get("task") if entry else None
    return bool(task and not task.done())


STANDS = ("low", "medium", "high")


def _settings(ctrl, kind: str) -> dict:
    """De vermogensinstellingen van het apparaat: Vermogen op Hoog (W); een Eurom ook Laag en Midden (% van Hoog)."""
    values = getattr(ctrl, "values", None) or {}

    def number(key):
        value = values.get(key)
        return None if value is None else float(value)

    out = {"power_high_watts": number("power_high_watts")}
    if kind == BACKEND_STAGE:
        out.update(power_low=number("power_low"), power_medium=number("power_medium"))
    return out


def _stands(ctrl) -> list[str]:
    """De standen die een Eurom zelf aanbiedt (laag, midden, hoog). Een elektrisch apparaat heeft er geen."""
    if getattr(ctrl, "backend_kind", None) != BACKEND_STAGE:
        return []
    physical = getattr(ctrl, "physical", None)
    offered = (physical.attributes.get("fan_modes") or []) if physical else []
    return [stand for stand in STANDS if stand in offered]


# Zo ver boven de eigen meting van het apparaat gaat zijn doel tijdens de meting.
PROBE_MARGIN = 3.0


def _probe_setpoint(physical) -> float | None:
    """Een apparaat met een eigen thermostaat verwarmt niet als de kamer warmer is dan zijn doel; de meting
    zou dan 0 W geven. Dit is het doel waarmee het zeker verwarmt, of None als dat niet nodig is."""
    attrs = physical.attributes if physical else {}
    target, current = attrs.get("temperature"), attrs.get("current_temperature")
    if target is None or current is None:
        return None
    step = float(attrs.get("target_temp_step") or 0.5)
    wanted = math.ceil((float(current) + PROBE_MARGIN) / step) * step
    if attrs.get("max_temp") is not None:
        wanted = min(wanted, float(attrs["max_temp"]))
    return wanted if wanted > float(target) else None


async def _set_target(hass: HomeAssistant, ctrl, value: float) -> None:
    """Zet het doel op het apparaat zelf, en onthoud het als eigen opdracht."""
    if ctrl.backend_kind == BACKEND_STAGE:
        ctrl.feedback.note_own("temperature", value)
    elif ctrl.setpoint_backend is not None:
        ctrl.setpoint_backend.remember_sent("temperature", value)
    await hass.services.async_call("climate", "set_temperature",
                                   {"entity_id": ctrl.source, "temperature": value}, blocking=True)


async def _raise_target(hass: HomeAssistant, ctrl, entry: dict) -> None:
    physical = hass.states.get(ctrl.source)
    wanted = _probe_setpoint(physical)
    if wanted is None:
        return
    if "prev_setpoint" not in entry:
        entry["prev_setpoint"] = physical.attributes["temperature"]
        await _remember(hass, entry)  # eerst vastleggen, dan pas verzetten
    await _set_target(hass, ctrl, wanted)


async def _restore_target(hass: HomeAssistant, ctrl, entry: dict) -> None:
    """Na de meting het eigen doel van het apparaat terug; gaat het daardoor aan, dan weer uit."""
    previous = entry.pop("prev_setpoint", None)
    if previous is None:
        return
    await _set_target(hass, ctrl, previous)
    state = hass.states.get(ctrl.source)
    if state is not None and state.state != "off":
        await _set_device(hass, ctrl, False, None)


async def _set_device(hass: HomeAssistant, ctrl, on: bool, stand: str | None) -> None:
    """Aan of uit. Elektrisch: Heat of Off. Eurom: Heat met de gekozen stand, of Off."""
    if ctrl.backend_kind == BACKEND_STAGE:
        if on:
            await hass.services.async_call("climate", "set_hvac_mode",
                                           {"entity_id": ctrl.source, "hvac_mode": "heat"}, blocking=True)
            await hass.services.async_call("climate", "set_fan_mode",
                                           {"entity_id": ctrl.source, "fan_mode": stand}, blocking=True)
        else:
            await hass.services.async_call("climate", "set_hvac_mode",
                                           {"entity_id": ctrl.source, "hvac_mode": "off"}, blocking=True)
        return
    # Een elektrisch apparaat is aan met Heat en uit met Off (zoals SetpointBackend het ook doet).
    await hass.services.async_call("climate", "set_hvac_mode",
                                   {"entity_id": ctrl.source, "hvac_mode": "heat" if on else "off"},
                                   blocking=True)


# Elke seconde een meting: bij korte fasen (5 s) blijven er zo genoeg punten over.
SAMPLE_S = 1.0
# Hoe lang één schakelopdracht maximaal mag duren voordat de meting stopt en de kachel teruggezet wordt.
SWITCH_TIMEOUT_S = 15
# Het terugzetten (ook met de stappen van "terugzetten per") mag niet eindeloos duren.
RESTORE_TIMEOUT_S = 120


async def _restore_mode(hass: HomeAssistant, ctrl, entry: dict) -> None:
    """Na de test zet de kachel de stand terug die hij vóór de test had (meestal Automatisch).
    De andere kachels (als die uit stonden voor de meting) krijgen hun eigen stand uit de snapshot terug."""
    step = entry.get("restore_step") or 0
    first = True
    prev = entry.get("prev_mode")
    if prev and prev != "off":
        await ctrl.set_mode(prev)
        first = False
    # In stappen, elke "step" seconden: anders trekt het huis in één keer alle kachels aan (stroompiek).
    todo = _to_restore(entry)
    entry["restore_total"] = len(todo)
    for number, (other_id, mode) in enumerate(todo, start=1):
        other = _ctrl(hass, other_id)
        if other is None:
            continue
        if not first and step:
            await asyncio.sleep(step)
        first = False
        await other.set_mode(mode)
        entry["restore_done"] = number


async def _isolate(hass: HomeAssistant, own_id: str) -> dict:
    """Zet alle andere kachels (elektrisch en Euroms) uit, en geef hun stand terug als snapshot."""
    snapshot = {}
    for other_id, other in hass.data.get(DOMAIN, {}).items():
        if other_id == own_id or not hasattr(other, "source"):
            continue
        if getattr(other, "backend_kind", None) not in (BACKEND_ELECTRIC_SETPOINT, BACKEND_STAGE):
            continue
        if other.mode != "off":
            snapshot[other_id] = other.mode
            await other.set_mode("off")
    return snapshot


def _session(hass: HomeAssistant, ctrl, entry: dict, p1_sensor: str):
    """De meter en de schakelaar van één meting. Beide leggen hun werk vast in `entry`."""
    entry.update(series=[], phases=[], heater_on=False, t0=time.monotonic())

    def elapsed() -> float:
        return round(time.monotonic() - entry["t0"], 1)

    def read_watts() -> float:
        state = hass.states.get(p1_sensor)
        try:
            watts = float(state.state)
        except (AttributeError, TypeError, ValueError) as exc:
            raise RuntimeError(f"De P1-meter ({p1_sensor}) geeft geen waarde") from exc
        if len(entry["series"]) < MAX_POINTS:
            entry["series"].append([elapsed(), round(watts, 1), entry["heater_on"]])
        return watts

    async def switch(on: bool) -> None:
        # Een schakelopdracht die niet terugkomt, mag de meting niet eindeloos ophouden.
        try:
            async with asyncio.timeout(SWITCH_TIMEOUT_S):
                await _set_device(hass, ctrl, on, entry.get("stand"))
                if on:
                    await _raise_target(hass, ctrl, entry)
        except TimeoutError as exc:
            raise RuntimeError(f"Schakelen duurde langer dan {SWITCH_TIMEOUT_S} s; de meting is gestopt.") from exc
        entry["heater_on"] = on
        entry["phases"].append([elapsed(), on, entry.get("stand")])

    return read_watts, switch


def _to_restore(entry: dict) -> list[tuple[str, str]]:
    """De andere kachels die na de meting weer aan moeten (wat al op uit stond blijft uit)."""
    return [(other_id, mode) for other_id, mode in (entry.get("snapshot") or {}).items() if mode and mode != "off"]


def _restore_timeout(entry: dict) -> int:
    """De limiet groeit mee met het aantal stappen: veel kachels met 5 s ertussen mag lang duren."""
    return RESTORE_TIMEOUT_S + (entry.get("restore_step") or 0) * (len(_to_restore(entry)) + 1)


def _any_running(store: dict) -> bool:
    """Loopt er ergens een meting (of het terugzetten daarvan)? Dan mag er geen tweede starten:
    die zou dezelfde kachels uit- en weer aanzetten."""
    return any(_running(entry) for entry in store.values())


def _may_cancel(entry: dict) -> bool:
    """Stop mag de meting afbreken, maar nooit het terugzetten (dan blijven kachels uit staan),
    en niet een tweede keer terwijl de eerste Stop nog bezig is met uitschakelen."""
    return entry.get("step") != "terugzetten" and not entry.get("stopping")


async def _finish(hass: HomeAssistant, ctrl, entry: dict, end: dict) -> dict:
    """Zet de kachel terug en zet daarna pas de eindstatus. Zo start de pagina de volgende stand
    niet eerder (anders loopt de oude nog), en blijft de status nooit op "bezig" hangen als het terugzetten faalt."""
    entry["step"] = "terugzetten"  # de pagina toont dan "bezig met terugzetten" in plaats van een stille wacht
    limit = _restore_timeout(entry)
    try:
        async with asyncio.timeout(limit):
            await _restore_target(hass, ctrl, entry)
            await _restore_mode(hass, ctrl, entry)
    except TimeoutError:
        end = {"status": "fout", "error": f"Terugzetten duurde langer dan {limit} s; controleer de kachel."}
    except Exception as exc:  # noqa: BLE001 - de melding moet de pagina bereiken
        end = {"status": "fout", "error": f"Terugzetten mislukt: {exc}"}
    # Stopt Home Assistant zelf, dan blijft het bewaard en zetten we het na de start nog eens terug.
    if not hass.is_stopping:
        await _forget(hass, entry["entry_id"])
    entry.pop("step", None)
    entry.update(end)
    return end


def _record(entry: dict, result: pl.Result, offset: float) -> dict:
    """Bewaar de uitkomst van de stand die net gemeten is. De tijden van de cycli schuiven mee met het
    moment waarop deze stand begon, zodat ze kloppen met de grafiek van de hele reeks."""
    out = asdict(result)
    for key in ("cycle_start", "cycle_end"):
        out[key] = tuple(round(value + offset, 1) for value in out[key])
    entry.setdefault("results", {})[entry.get("stand") or "aan"] = out
    entry["result"] = out
    return out


async def _learn(hass: HomeAssistant, ctrl, entry: dict, p1_sensor: str) -> None:
    """Het automatische leren: VCC schakelt in cycli en legt de meting vast."""
    read_watts, switch = _session(hass, ctrl, entry, p1_sensor)
    entry["switch"] = switch
    ctrl.power_learning = True
    end: dict = {"status": "gestopt"}
    try:
        result = None
        for stand in entry.get("stands") or [entry.get("stand")]:
            entry["stand"] = stand  # de schakelaar leest de stand hier
            offset = time.monotonic() - entry["t0"]
            entry["stand_started"] = round(offset, 1)  # voor de meetbalk van deze stand
            samples = await pl.run(cycles=entry["cycles"], on_seconds=entry["on_seconds"],
                                   off_seconds=entry["off_seconds"], switch=switch,
                                   read_watts=read_watts, now=time.monotonic, sleep=asyncio.sleep,
                                   sample_every=SAMPLE_S)
            result = _record(entry, pl.analyze(samples), offset)
        end = {"status": "klaar", "result": result}
    except asyncio.CancelledError:
        raise
    except Exception as exc:  # noqa: BLE001 - de gebruiker krijgt de melding; de kachel staat dan uit
        end = {"status": "fout", "error": str(exc)}
    finally:
        ctrl.power_learning = False
        end = await _finish(hass, ctrl, entry, end)


async def _measure_manual(hass: HomeAssistant, ctrl, entry: dict, p1_sensor: str) -> None:
    """Het handmatige meten: de gebruiker schakelt, de wizard meet tot de gebruiker stopt."""
    read_watts, switch = _session(hass, ctrl, entry, p1_sensor)
    entry["switch"] = switch
    control = entry["control"]
    ctrl.power_learning = True
    end: dict = {"status": "gestopt"}
    try:
        samples = await pl.run_manual(control=control, switch=switch, read_watts=read_watts,
                                      now=time.monotonic, sleep=asyncio.sleep, sample_every=SAMPLE_S)
        end = {"status": "klaar", "result": _record(entry, pl.analyze(samples), 0.0)}
    except asyncio.CancelledError:
        raise
    except Exception as exc:  # noqa: BLE001
        end = {"status": "fout", "error": str(exc)}
    finally:
        ctrl.power_learning = False
        end = await _finish(hass, ctrl, entry, end)


@callback
@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): WS_START,
    vol.Required("entry_id"): str,
    vol.Optional("mode", default=AUTO): vol.In([AUTO, MANUAL]),
    vol.Optional("cycles", default=pl.DEFAULT_CYCLES): vol.Coerce(int),
    vol.Optional("on_seconds", default=pl.DEFAULT_PHASE_S): vol.Coerce(int),
    vol.Optional("off_seconds", default=pl.DEFAULT_PHASE_S): vol.Coerce(int),
    vol.Optional("stand", default=""): str,
    # Meer standen na elkaar (alleen automatisch): één keer isoleren, na de laatste stand één keer terug.
    vol.Optional("stands", default=[]): [str],
    vol.Optional("isolate", default=False): bool,
    vol.Optional("restore_step", default=5): vol.Coerce(int),  # stappen bij het terugzetten, tegen een stroompiek
})
@websocket_api.async_response
async def ws_start(hass, connection, msg):
    ctrl = _ctrl(hass, msg["entry_id"])
    if ctrl is None:
        connection.send_error(msg["id"], "not_found", "Dit apparaat bestaat niet (meer).")
        return
    if ctrl.backend_kind not in (BACKEND_ELECTRIC_SETPOINT, BACKEND_STAGE):
        connection.send_error(msg["id"], "unsupported", "Het vermogen leren werkt voor elektrische apparaten en de Euroms.")
        return
    stand = msg["stand"] or None
    stands = list(msg["stands"]) or [stand]
    if msg["mode"] == MANUAL:
        stands = stands[:1]
    if not 0 <= msg["restore_step"] <= 60:
        connection.send_error(msg["id"], "invalid", "Terugzetten per: kies 0 tot 60 seconden (0 is meteen).")
        return
    if ctrl.backend_kind != BACKEND_STAGE:
        stands = [None]
    elif any(s not in _stands(ctrl) for s in stands):
        connection.send_error(msg["id"], "invalid", "Kies een stand die dit apparaat heeft (laag, midden of hoog).")
        return
    mode = msg["mode"]
    if mode == AUTO:
        problem = pl.validate(msg["cycles"], msg["on_seconds"], msg["off_seconds"])
        if problem:
            connection.send_error(msg["id"], "invalid", problem)
            return
    house = await async_get_house(hass)
    if not house.p1_power_sensor:
        connection.send_error(msg["id"], "no_p1", "Er is geen P1-meter gekoppeld aan het huis.")
        return
    store = _store(hass)
    if _any_running(store) or hass.data.get(_RECOVERING):
        connection.send_error(msg["id"], "running",
                              "Er loopt al een meting of het terugzetten is nog bezig. Wacht tot die klaar is.")
        return
    # De test zet het apparaat zelf op Uit (VCC blijft er dan af) en zet het na afloop terug.
    prev_mode = ctrl.mode
    if prev_mode != "off":
        await ctrl.set_mode("off")
    # Optioneel: alle andere kachels uit tijdens de meting; na afloop krijgen ze hun eigen stand terug.
    snapshot = await _isolate(hass, msg["entry_id"]) if msg["isolate"] else {}
    entry = {"entry_id": msg["entry_id"], "mode": mode, "status": "bezig", "result": None, "error": None, "series": [], "phases": [],
             "prev_mode": prev_mode, "snapshot": snapshot, "restore_step": msg["restore_step"],
             "heater_on": False, "cycles": msg["cycles"], "on_seconds": msg["on_seconds"],
             "off_seconds": msg["off_seconds"], "p1_sensor": house.p1_power_sensor, "stand": stands[0], "stands": stands, "results": {}}
    await _remember(hass, entry)
    if mode == AUTO:
        coro = _learn(hass, ctrl, entry, house.p1_power_sensor)
    else:
        entry["control"] = pl.ManualControl()
        coro = _measure_manual(hass, ctrl, entry, house.p1_power_sensor)
    entry["task"] = hass.async_create_task(coro)
    store[msg["entry_id"]] = entry
    connection.send_result(msg["id"], _public(entry))


@callback
@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): WS_SWITCH, vol.Required("entry_id"): str, vol.Required("on"): bool,
})
@websocket_api.async_response
async def ws_switch(hass, connection, msg):
    """Handmatige variant: de gebruiker zet het apparaat aan of uit; de meting gaat door."""
    entry = _store(hass).get(msg["entry_id"])
    if not _running(entry) or entry.get("mode") != MANUAL or "switch" not in entry:
        connection.send_error(msg["id"], "not_manual", "Er loopt geen handmatige meting voor dit apparaat.")
        return
    entry["control"].on = msg["on"]
    await entry["switch"](msg["on"])
    connection.send_result(msg["id"], _public(entry))


@callback
@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): WS_STATUS, vol.Required("entry_id"): str})
def ws_status(hass, connection, msg):
    entry = _store(hass).get(msg["entry_id"])
    # Een meting die niet meer loopt maar nog op "bezig" staat, is onverwacht gestopt: dat melden we, anders hangt de pagina.
    if entry and entry.get("status") == "bezig" and not _running(entry):
        entry.update(status="fout", error="De meting is onverwacht gestopt; controleer de kachels.")
    connection.send_result(msg["id"], _public(entry) if entry else {"status": "geen"})


@callback
@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): WS_STOP, vol.Required("entry_id"): str})
def ws_stop(hass, connection, msg):
    entry = _store(hass).get(msg["entry_id"])
    if not _running(entry):
        connection.send_result(msg["id"], {"stopping": False})
        return
    if entry.get("mode") == MANUAL:
        # De handmatige meting stopt bij de volgende meting en zet de kachel dan uit (in run_manual).
        entry["control"].stopped = True
    elif _may_cancel(entry):
        entry["stopping"] = True
        entry["task"].cancel()  # de automatische run zet de kachel zelf uit (finally)
    connection.send_result(msg["id"], {"stopping": True})


@callback
@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): WS_DEVICES})
def ws_devices(hass, connection, msg):
    """De elektrische apparaten die je kunt testen (de keuzelijst op de testpagina)."""
    out = []
    rooms = {a.id: a.name for a in ar.async_get(hass).async_list_areas()}
    for entry_id, ctrl in hass.data.get(DOMAIN, {}).items():
        kind = getattr(ctrl, "backend_kind", None)
        if kind not in (BACKEND_ELECTRIC_SETPOINT, BACKEND_STAGE) or not hasattr(ctrl, "source"):
            continue
        # Per apparaat de bedien-opties: een elektrisch apparaat heeft aan en uit; een Eurom zijn standen.
        out.append({"entry_id": entry_id, "name": display_name(hass, ctrl), "mode": ctrl.mode,
                    "kind": "stage" if kind == BACKEND_STAGE else "electric", "stands": _stands(ctrl),
                    "settings": _settings(ctrl, kind), "room": rooms.get(room_area(hass, ctrl))})
    connection.send_result(msg["id"], {"devices": sorted(out, key=lambda d: str(d["name"]).lower())})


def async_register(hass: HomeAssistant) -> None:
    async_at_started(hass, _recover)
    for handler in (ws_start, ws_switch, ws_status, ws_stop, ws_devices):
        websocket_api.async_register_command(hass, handler)
