"""Vermogen leren van een elektrische kachel (eigenaar, 2026-12-28).

De wizard schakelt een kachel in cycli aan en uit en leest de P1-meter (het huisvermogen) mee.
Per aan-fase telt het verschil met de uit-fases eromheen als het vermogen van die kachel. De
eindgebruiker kiest zelf de cycli en de duur, en wat er met het resultaat gebeurt: deze module
meet en geeft een betrouwbaarheid, en past niets zelf toe.

Deze module is bewust zonder Home Assistant: de analyse is zuiver, de runner krijgt de schakelaar
en de meter als functies mee (zo is hij zonder HA te testen).
"""
from __future__ import annotations

import bisect
import statistics
from dataclasses import dataclass, replace

# Onder dit aantal watt is het verschil niet betrouwbaar te meten tegen het gewone verbruik.
MIN_WATTS = 50.0
# Het eerste deel van elke fase telt niet mee: de meter loopt in.
SETTLE_FRACTION = 0.4

MIN_CYCLES = 1
MAX_CYCLES = 10
MIN_PHASE_S = 5
MAX_PHASE_S = 1800
DEFAULT_CYCLES = 3
DEFAULT_PHASE_S = 30
# De P1-meter loopt achter op het schakelen (meten, middelen, doorsturen). Zo ver zoeken we die vertraging.
MAX_LAG_S = 30.0
# Met het vermogen van het typeplaatje erbij telt een cyclus alleen mee binnen deze marge eromheen.
DEFAULT_MARGIN_PCT = 25.0
MIN_MARGIN_PCT = 5.0
MAX_MARGIN_PCT = 100.0
# Een kachel op een vaste stand trekt vrijwel constant: een meting tijdens Aan die zo ver van de waarde van
# zijn cyclus ligt, telt als onrustig. Daaruit volgt mee hoe betrouwbaar de uitkomst is.
FLAT_PCT = 5.0
FLAT_MIN_W = 30.0
FLAT_HIGH, FLAT_MIDDLE = 85.0, 70.0


@dataclass(frozen=True)
class Sample:
    t: float  # seconden sinds de start
    watts: float  # P1-vermogen van het huis
    on: bool  # stond de kachel aan op dat moment


# Een cyclus die zo ver van de mediaan afwijkt, telt niet mee: waarschijnlijk schakelde er tussendoor een
# ander apparaat aan (een koelkast, een andere kachel). Bij minder dan drie cycli filteren we niet.
FILTER_PCT = 15.0
FILTER_MIN_W = 50.0


@dataclass(frozen=True)
class Result:
    watts: float | None  # gemeten vermogen van de kachel, of None als het niet meetbaar is
    cycles: int  # hoeveel aan-fases er meetellen (de betrouwbare)
    spread_pct: float | None  # spreiding van de meetellende cycli, als percentage van het vermogen
    reliability: str  # "hoog", "midden", "laag" of "niet meetbaar"
    note: str  # één zin voor de eigenaar, in het Nederlands
    # Per aan-fase, in volgorde: het verschil in W, de starttijd in seconden, en of hij meetelt.
    cycle_watts: tuple[float, ...] = ()
    cycle_start: tuple[float, ...] = ()
    cycle_kept: tuple[bool, ...] = ()
    cycle_end: tuple[float, ...] = ()
    # Het huisverbruik zonder de kachel rond elke cyclus (voor de grafiek).
    cycle_base: tuple[float, ...] = ()
    # Per cyclus: welk deel (%) van de metingen tijdens Aan vlak bleef, en of de gebruiker hem zelf koos.
    cycle_flat: tuple[float, ...] = ()
    cycle_chosen: tuple[bool, ...] = ()
    flat_pct: float | None = None  # hetzelfde over de meetellende cycli
    lag_s: float = 0.0  # hoeveel de meter achterliep op het schakelen
    expected_watts: float | None = None  # uit het typeplaatje, als dat is ingevuld
    window: tuple[float, float] | None = None  # waarbinnen een cyclus meetelt


def _runs(samples: list[Sample]) -> list[tuple[bool, list[Sample]]]:
    """Opeenvolgende stukken met dezelfde stand (aan of uit)."""
    runs: list[tuple[bool, list[Sample]]] = []
    for s in samples:
        if runs and runs[-1][0] == s.on:
            runs[-1][1].append(s)
        else:
            runs.append((s.on, [s]))
    return runs


def _states(samples: list[Sample], lag: float) -> list[bool]:
    """Per meetmoment de stand van `lag` seconden eerder (vóór de eerste meting: uit)."""
    times = [s.t for s in samples]
    out = []
    for s in samples:
        i = bisect.bisect_right(times, s.t - lag) - 1
        out.append(samples[i].on if i >= 0 else False)
    return out


def meter_lag(samples: list[Sample]) -> float:
    """Hoeveel seconden de meter achterloopt: de verschuiving waarbij aan en uit het verst uit elkaar liggen."""
    runs = _runs(samples)
    if len(runs) < 3:
        return 0.0
    starts = [run[0].t for _, run in runs]
    limit = min(MAX_LAG_S, min(b - a for a, b in zip(starts, starts[1:])) * 0.75)

    def separation(lag: float) -> float:
        states = _states(samples, lag)
        on = [s.watts for s, state in zip(samples, states) if state]
        off = [s.watts for s, state in zip(samples, states) if not state]
        return statistics.fmean(on) - statistics.fmean(off) if on and off else float("-inf")

    plain = separation(0.0)
    best_lag, best = 0.0, plain
    lag = 1.0
    while lag <= limit:
        value = separation(lag)
        if value > best:
            best_lag, best = lag, value
        lag += 1.0
    # Een klein verschil is ruis: dan niet verschuiven.
    return best_lag if best - plain > max(10.0, abs(plain) * 0.05) else 0.0


def _steady(run: list[Sample]) -> float | None:
    """De waarde van het stuk nadat de meter is ingelopen (de mediaan: een losse piek telt niet)."""
    if len(run) < 2:
        return None
    start, end = run[0].t, run[-1].t
    cut = start + (end - start) * SETTLE_FRACTION
    steady = [s.watts for s in run if s.t >= cut]
    return statistics.median(steady) if steady else None


def _flat(run: list[Sample], level: float, watts: float) -> float:
    """Welk deel (%) van het ingelopen stuk binnen de tolerantie rond `level` bleef."""
    cut = run[0].t + (run[-1].t - run[0].t) * SETTLE_FRACTION
    steady = [s.watts for s in run if s.t >= cut]
    tolerance = max(FLAT_MIN_W, abs(watts) * FLAT_PCT / 100)
    return sum(abs(w - level) <= tolerance for w in steady) / len(steady) * 100


def analyze(samples: list[Sample], expected_watts: float | None = None,
            margin_pct: float = DEFAULT_MARGIN_PCT, cuts=(), choices=(), bases=()) -> Result:
    """Het vermogen van de kachel uit een reeks metingen met aan- en uitfases.

    Eerst wordt de vertraging van de meter geschat en de reeks daarvoor verschoven. Per aan-fase: de
    waarde van die fase min die van de uit-fases ervoor en erna; een aan-fase zonder uit-fase aan beide
    kanten telt niet mee. Is het vermogen volgens het typeplaatje bekend, dan tellen alleen de cycli
    binnen de marge daaromheen; anders vallen de cycli af die sterk van de rest afwijken.

    De gebruiker kan bijsturen: `cuts` zijn stukken (van, tot) die niet meetellen, `choices` zijn paren
    (tijdstip, meetellen) die voor de cyclus rond dat tijdstip boven de automatische keuze gaan.
    `bases` zijn blokken (van, tot, watt) waarin de gebruiker het basisverbruik zelf aanwijst: een aan-fase
    die zo'n blok raakt gebruikt dat getal in plaats van de uit-fases eromheen (die vervuild kunnen zijn),
    en heeft die uit-fases dan niet nodig. Raken er meer blokken dezelfde fase, dan telt het laatste.
    """
    lag = meter_lag(samples)
    if lag:
        samples = [replace(s, on=state) for s, state in zip(samples, _states(samples, lag))]
    # Pas na het schatten van de vertraging knippen: die schatting heeft de hele reeks nodig.
    if cuts:
        samples = [s for s in samples if not any(a <= s.t <= b for a, b in cuts)]
    runs = _runs(samples)
    cycles: list[tuple[float, float, float, float]] = []  # (start, eind, verschil in W, verbruik zonder)
    flats: list[float] = []
    for i, (on, run) in enumerate(runs):
        if not on:
            continue
        during = _steady(run)
        if during is None:
            continue
        set_base = next((w for a, b, w in reversed(list(bases)) if a <= run[-1].t and b >= run[0].t), None)
        if set_base is None:
            if i == 0 or i == len(runs) - 1:
                continue
            before = _steady(runs[i - 1][1])
            after = _steady(runs[i + 1][1])
            if before is None or after is None:
                continue
            base = (before + after) / 2
        else:
            base = set_base
        # De tijden terug naar het moment van schakelen, zodat ze bij de tijdlijn passen.
        cycles.append((max(0.0, run[0].t - lag), max(0.0, run[-1].t - lag), during - base, base))
        flats.append(_flat(runs[i][1], during, during - base))

    window = None
    if expected_watts:
        share = max(MIN_MARGIN_PCT, min(MAX_MARGIN_PCT, margin_pct)) / 100
        window = (round(expected_watts * (1 - share)), round(expected_watts * (1 + share)))
    extra = dict(lag_s=lag, expected_watts=None if not expected_watts else round(expected_watts), window=window)

    if not cycles:
        return Result(None, 0, None, "niet meetbaar",
                      "Geen bruikbare cyclus: er is geen uit-fase voor en na een aan-fase gemeten.", **extra)
    deltas = [d for _, _, d, _ in cycles]
    kept = [True] * len(deltas)
    if window:
        kept = [window[0] <= d <= window[1] for d in deltas]
    elif len(deltas) >= 3:
        centre = statistics.median(deltas)
        tolerance = max(abs(centre) * FILTER_PCT / 100, FILTER_MIN_W)
        kept = [abs(d - centre) <= tolerance for d in deltas]
    automatic = list(kept)
    chosen = [False] * len(deltas)
    for moment, keep in choices:
        for i, (start, end, _, _) in enumerate(cycles):
            if start <= moment <= end:
                kept[i], chosen[i] = bool(keep), True
    usable = [d for d, k in zip(deltas, kept) if k]
    if not usable and not any(chosen):
        usable = deltas  # alles viel vanzelf af: toon dan toch wat er gemeten is
    excluded = sum(1 for a, c in zip(automatic, chosen) if not a and not c)
    per_cycle = dict(cycle_watts=tuple(round(d, 1) for d in deltas),
                     cycle_start=tuple(round(s, 1) for s, _, _, _ in cycles),
                     cycle_end=tuple(round(e, 1) for _, e, _, _ in cycles),
                     cycle_base=tuple(round(b, 1) for _, _, _, b in cycles),
                     cycle_kept=tuple(kept), cycle_chosen=tuple(chosen),
                     cycle_flat=tuple(round(f, 1) for f in flats), **extra)
    if not usable:
        return Result(None, 0, None, "niet meetbaar", "Alle cycli staan uit: zet er minstens een weer aan.",
                      **per_cycle)

    used_flats = [f for f, k in zip(flats, kept) if k] or flats
    flat = statistics.fmean(used_flats)
    per_cycle["flat_pct"] = round(flat, 1)
    watts = statistics.median(usable)
    if watts < MIN_WATTS:
        return Result(None, len(usable), None, "niet meetbaar",
                      f"Het verschil is {round(watts)} W: te weinig om betrouwbaar te meten tegen het gewone verbruik.",
                      **per_cycle)
    if window and not any(kept) and not any(chosen):
        return Result(round(watts), 0, None, "laag",
                      "Geen enkele cyclus valt binnen het verwachte venster: controleer het typeplaatje en de stand.",
                      **per_cycle)
    spread = (max(usable) - min(usable)) / watts * 100 if len(usable) > 1 else None
    if len(usable) >= 3 and spread is not None and spread <= 10 and flat >= FLAT_HIGH:
        reliability, note = "hoog", "De cycli liggen dicht bij elkaar."
    elif flat < FLAT_MIDDLE:
        reliability, note = "laag", ("Tijdens Aan schommelt het verbruik: waarschijnlijk liep er iets anders mee. "
                                     "Knip dat stuk weg of meet opnieuw.")
    elif len(usable) == 2 and (spread is None or spread <= 10):
        reliability, note = "midden", "Voor een hoge betrouwbaarheid zijn minstens 3 cycli nodig."
    elif len(usable) >= 2 and (spread is None or spread <= 25):
        reliability, note = "midden", "De cycli verschillen een beetje; meer cycli geven een zekerder getal."
    else:
        reliability, note = "laag", "De cycli verschillen veel of het zijn er te weinig: meet opnieuw met meer cycli."
    if excluded:
        plural = "sen" if excluded > 1 else ""
        why = ("die vielen buiten het verwachte venster." if window
               else "die week sterk af, waarschijnlijk schakelde er een ander apparaat mee.")
        note += f" {excluded} cyclus{plural} weggelaten: {why}"
    return Result(round(watts), len(usable), None if spread is None else round(spread, 1), reliability, note,
                  **per_cycle)


def validate(cycles: int, on_seconds: int, off_seconds: int) -> str | None:
    """Een foutmelding als de keuze van de eigenaar buiten de grenzen valt, anders None."""
    if not MIN_CYCLES <= cycles <= MAX_CYCLES:
        return f"Aantal cycli moet tussen {MIN_CYCLES} en {MAX_CYCLES} liggen."
    for name, value in (("aan", on_seconds), ("uit", off_seconds)):
        if not MIN_PHASE_S <= value <= MAX_PHASE_S:
            return f"Duur van de {name}-fase moet tussen {MIN_PHASE_S} en {MAX_PHASE_S} seconden liggen."
    return None


@dataclass
class ManualControl:
    """De stand van een handmatige meting: de gebruiker zet de kachel aan of uit met de knoppen,
    de wizard meet alleen mee. `stopped` beëindigt de meting bij de volgende meting."""
    on: bool = False
    stopped: bool = False


async def run_manual(*, control: ManualControl, switch, read_watts, now, sleep,
                     sample_every: float = 5.0) -> list[Sample]:
    """Meet tot `control.stopped`; de kachel staat dan uit. De stand per meetmoment komt uit
    `control.on`, die de knoppen van de gebruiker zetten."""
    samples: list[Sample] = []
    start = now()
    try:
        while not control.stopped:
            samples.append(Sample(now() - start, float(read_watts()), control.on))
            await sleep(sample_every)
    finally:
        await switch(False)
    return samples


async def run(*, cycles: int, on_seconds: float, off_seconds: float, switch, read_watts, now, sleep,
              sample_every: float = 5.0) -> list[Sample]:
    """Schakelt de kachel cycli lang aan en uit en legt de meter vast.

    `switch(on)` zet de kachel aan of uit; `read_watts()` geeft het huisvermogen; `now()` de tijd
    in seconden; `sleep(s)` wacht. Aan het eind staat de kachel uit (ook bij een fout of annulering).
    """
    samples: list[Sample] = []
    start = now()
    # Eerst een uit-fase als nulmeting: elke aan-fase heeft dan een uit-fase ervoor en erna.
    phases = [(False, off_seconds)]
    for _ in range(cycles):
        phases += [(True, on_seconds), (False, off_seconds)]
    try:
        for on, duration in phases:
            await switch(on)
            phase_end = now() + duration
            while now() < phase_end:
                samples.append(Sample(now() - start, float(read_watts()), on))
                await sleep(sample_every)
    finally:
        await switch(False)
    return samples
