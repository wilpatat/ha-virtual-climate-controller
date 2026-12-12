"""Band control (the 0.6.x strategy) as an adviser in percent.

Power stages of the Eurom as a fraction of High (Alutherm 2000: 800/1200/2000 W).
The default is 40/60/100 %; Low and Medium can be set per heater (stage_powers).
"""
from dataclasses import dataclass

STAGE_PERCENT = {"off": 0, "low": 40, "medium": 60, "high": 100}
STAGES = ("off", "low", "medium", "high")


def stage_powers(low: float, medium: float) -> dict:
    """Percent of full power per stage for a heater whose Low and Medium are set."""
    return {"off": 0, "low": float(low), "medium": float(medium), "high": 100}


def stage_percent(stage: str, powers: dict | None = None) -> float:
    """Percent of full power for a stage; unknown counts as off."""
    return (powers or STAGE_PERCENT).get(stage, 0)


@dataclass(frozen=True)
class BandSettings:
    medium: float
    high: float
    hysteresis: float

    @classmethod
    def from_values(cls, values: dict) -> "BandSettings":
        return cls(float(values["medium"]), float(values["high"]), float(values["hysteresis"]))


@dataclass(frozen=True)
class BandAdvice:
    stage: str
    percent: int
    explanation: str


def band_stage(delta: float, active: str, manual: str, settings: BandSettings) -> str:
    """Stage chosen by the band thresholds.

    delta: target minus measured temperature. active: the stage commanded now
    ("off", "low", "medium", "high" or "unknown"). manual: "auto" or a fixed
    stage chosen by the user.
    """
    if delta <= 0 or manual == "off":
        return "off"
    h, m, hi = settings.hysteresis, settings.medium, settings.high
    if manual != "auto":
        if active in ("off", "unknown") and delta < h:
            return "off"
        return manual
    if active in ("off", "unknown"):
        if delta < h:
            return "off"
        if delta >= hi + h:
            return "high"
        if delta >= m + h:
            return "medium"
        return "low"
    if active == "low":
        if delta >= hi + h:
            return "high"
        if delta >= m + h:
            return "medium"
        return "low"
    if active == "medium":
        if delta >= hi + h:
            return "high"
        if delta <= m - h:
            return "low"
        return "medium"
    if active == "high":
        if delta <= m - h:
            return "low"
        if delta <= hi - h:
            return "medium"
        return "high"
    return "off"


def band_advice(delta: float, active: str, manual: str, settings: BandSettings, powers: dict | None = None) -> BandAdvice:
    stage = band_stage(delta, active, manual, settings)
    if manual != "auto":
        why = f"manual stage {manual}"
    elif stage == "off":
        why = "at or above target" if delta <= 0 else f"shortfall {delta:.2f} below restart {settings.hysteresis:.2f}"
    else:
        why = (f"shortfall {delta:.2f} with thresholds medium {settings.medium:.2f}, "
               f"high {settings.high:.2f}, hysteresis {settings.hysteresis:.2f}; was {active}")
    return BandAdvice(stage, stage_percent(stage, powers), why)
