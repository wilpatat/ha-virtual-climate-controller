"""Vermogen leren van een elektrische kachel (eigenaar, 2026-12-28).

De wizard schakelt een kachel in cycli aan en uit en leest de P1-meter (het huisvermogen) mee.
Per aan-fase telt het verschil met de uit-fases eromheen als het vermogen van die kachel. De
eindgebruiker kiest zelf de cycli en de duur, en wat er met het resultaat gebeurt: deze module
meet en geeft een betrouwbaarheid, en past niets zelf toe.

Deze module is bewust zonder Home Assistant: de analyse is zuiver, de runner krijgt de schakelaar
en de meter als functies mee (zo is hij zonder HA te testen).
"""
from __future__ import annotations

import statistics
from dataclasses import dataclass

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


def _runs(samples: list[Sample]) -> list[tuple[bool, list[Sample]]]:
    """Opeenvolgende stukken met dezelfde stand (aan of uit)."""
    runs: list[tuple[bool, list[Sample]]] = []
    for s in samples:
        if runs and runs[-1][0] == s.on:
            runs[-1][1].append(s)
        else:
            runs.append((s.on, [s]))
    return runs


def _steady_mean(run: list[Sample]) -> float | None:
    """Gemiddelde van het stuk nadat de meter is ingelopen."""
    if len(run) < 2:
        return None
    start, end = run[0].t, run[-1].t
    cut = start + (end - start) * SETTLE_FRACTION
    steady = [s.watts for s in run if s.t >= cut]
    return statistics.fmean(steady) if steady else None


def analyze(samples: list[Sample]) -> Result:
    """Het vermogen van de kachel uit een reeks metingen met aan- en uitfases.

    Per aan-fase: het gemiddelde van die fase min het gemiddelde van de uit-fases ervoor en erna.
    Heeft een aan-fase geen uit-fase aan beide kanten, dan telt hij niet mee.
    """
    runs = _runs(samples)
    cycles: list[tuple[float, float, float]] = []  # (start, eind van de aan-fase, verschil in W)
    for i, (on, run) in enumerate(runs):
        if not on or i == 0 or i == len(runs) - 1:
            continue
        before = _steady_mean(runs[i - 1][1])
        after = _steady_mean(runs[i + 1][1])
        during = _steady_mean(run)
        if before is None or after is None or during is None:
            continue
        cycles.append((run[0].t, run[-1].t, during - (before + after) / 2))

    if not cycles:
        return Result(None, 0, None, "niet meetbaar",
                      "Geen bruikbare cyclus: er is geen uit-fase voor en na een aan-fase gemeten.")
    deltas = [d for _, _, d in cycles]
    kept = [True] * len(deltas)
    if len(deltas) >= 3:
        centre = statistics.median(deltas)
        tolerance = max(abs(centre) * FILTER_PCT / 100, FILTER_MIN_W)
        kept = [abs(d - centre) <= tolerance for d in deltas]
    usable = [d for d, k in zip(deltas, kept) if k] or deltas
    excluded = len(deltas) - sum(kept)
    per_cycle = dict(cycle_watts=tuple(round(d, 1) for d in deltas),
                     cycle_start=tuple(round(s, 1) for s, _, _ in cycles),
                     cycle_end=tuple(round(e, 1) for _, e, _ in cycles),
                     cycle_kept=tuple(kept))

    watts = statistics.median(usable)
    if watts < MIN_WATTS:
        return Result(None, len(usable), None, "niet meetbaar",
                      f"Het verschil is {round(watts)} W: te weinig om betrouwbaar te meten tegen het gewone verbruik.",
                      **per_cycle)
    spread = (max(usable) - min(usable)) / watts * 100 if len(usable) > 1 else None
    if len(usable) >= 3 and spread is not None and spread <= 10:
        reliability, note = "hoog", "De cycli liggen dicht bij elkaar."
    elif len(usable) >= 2 and (spread is None or spread <= 25):
        reliability, note = "midden", "De cycli verschillen een beetje; meer cycli geven een zekerder getal."
    else:
        reliability, note = "laag", "De cycli verschillen veel of het zijn er te weinig: meet opnieuw met meer cycli."
    if excluded:
        note += (f" {excluded} cyclus{'sen' if excluded > 1 else ''} weggelaten: die week sterk af, "
                 "waarschijnlijk schakelde er een ander apparaat mee.")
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
