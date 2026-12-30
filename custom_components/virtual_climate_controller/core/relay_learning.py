"""Verbruik van een elektrische kachel leren uit de P1-meter (systeemtest, 2026-12-26).

Een elektrische thermostaat meldt zelf of zijn relais aan staat (hvac_action "heating"). VCC kent
alleen het ingestelde vermogen ("vast" in Watt). Deze module leert wat de kachel werkelijk trekt:
bij elke aan- of uitschakeling van het relais wordt de P1-meter vóór en na de schakeling vergeleken.
Het verschil is de stap, en dat is het verbruik van die kachel.

Regels (bewust streng, want een geraden verbruik is erger dan een ingesteld):
- Een schakeling telt alleen mee als de P1 in het venster voor en na de schakeling rustig is
  (geen grote sprong binnen een venster, dus geen andere apparaat dat ertussen schakelt).
- Een meting heeft minstens MIN_READINGS waarden voor én na de schakeling.
- De schatting is de mediaan van alle goede stappen. Hij is pas BETROUWBAAR bij minstens
  MIN_STEPS goede stappen én een spreiding van hooguit MAX_SPREAD_FRACTION van die mediaan.
  Anders blijft het ingestelde vermogen gelden en is de schatting alleen informatie.

Pure logica, geen Home Assistant. De aanroeper levert een reeks (tijd in s, P1 in W,
relais aan ja/nee) op volgorde van tijd. Het leren stuurt nog niets aan; het kijkt mee.
"""
from collections import deque
from statistics import median

PRE_WINDOW = (-60.0, -10.0)   # seconden vóór de schakeling
POST_WINDOW = (10.0, 60.0)    # seconden ná de schakeling (de P1 heeft tijd om te volgen)
MIN_READINGS = 3              # minimaal aantal P1-waarden in elk venster
MAX_WINDOW_SWING_W = 150.0    # grootste sprong binnen één venster: daarboven is de rest van het huis onrustig
MIN_STEPS = 3                 # minimaal aantal goede stappen voor een betrouwbare schatting
MAX_SPREAD_FRACTION = 0.2     # spreiding (max - min) als deel van de mediaan


SETTLE_AFTER_SWITCH = 10.0    # seconden die de P1 nodig heeft na een schakeling (en de vensters daarvan)


def step_estimates(series):
    """Het verbruik-per-schakeling uit een reeks (tijd, P1 W, relais aan).

    Geeft een lijst van (tijd van de schakeling, verbruik in W) voor elke schakeling die
    door de rustcontrole komt. Een venster loopt nooit over een andere schakeling heen: het
    voorvenster begint pas SETTLE_AFTER_SWITCH na de vorige schakeling, het navenster eindigt
    SETTLE_AFTER_SWITCH voor de volgende. Een aan-schakeling geeft een positieve stap; bij
    uitschakelen wordt het verschil omgekeerd, zodat ook die positief is.
    """
    switches = [i for i in range(1, len(series)) if series[i][2] != series[i - 1][2]]
    times = [series[i][0] for i in switches]
    estimates = []
    for k, i in enumerate(switches):
        t, _p1, relay_on = series[i]
        pre_lo = t + PRE_WINDOW[0]
        if k > 0:
            pre_lo = max(pre_lo, times[k - 1] + SETTLE_AFTER_SWITCH)
        pre_hi = t + PRE_WINDOW[1]
        post_lo = t + POST_WINDOW[0]
        post_hi = t + POST_WINDOW[1]
        if k + 1 < len(times):
            post_hi = min(post_hi, times[k + 1] - SETTLE_AFTER_SWITCH)
        before = [p for (tt, p, _r) in series if pre_lo <= tt <= pre_hi]
        after = [p for (tt, p, _r) in series if post_lo <= tt <= post_hi]
        if len(before) < MIN_READINGS or len(after) < MIN_READINGS:
            continue
        if max(before) - min(before) > MAX_WINDOW_SWING_W or max(after) - min(after) > MAX_WINDOW_SWING_W:
            continue
        step = median(after) - median(before)
        estimates.append((t, step if relay_on else -step))
    return estimates


def learned_watts(estimates):
    """De schatting uit de goede stappen, met zijn betrouwbaarheid.

    Geeft een dict: watts (mediaan of None), steps (aantal goede stappen), spread_fraction
    (spreiding als deel van de mediaan, of None) en reliable (bool).
    """
    values = [watts for _t, watts in estimates]
    steps = len(values)
    if steps < MIN_STEPS:
        return {"watts": None, "steps": steps, "spread_fraction": None, "reliable": False}
    centre = median(values)
    if centre <= 0:
        return {"watts": None, "steps": steps, "spread_fraction": None, "reliable": False}
    spread = (max(values) - min(values)) / centre
    return {
        "watts": round(centre),
        "steps": steps,
        # reliable is decided on the exact spread; the shown value is rounded to 4 decimals so a
        # spread just above the limit (0,2004) never shows as "0,2" next to "not reliable".
        "spread_fraction": round(spread, 4),
        "reliable": spread <= MAX_SPREAD_FRACTION,
    }


MAX_OBSERVED_SAMPLES = 3600   # ruim twee uur aan P1-waarden (om de paar seconden één): begrensd geheugen


class RelayObserver:
    """Keuze 3, stap 1 (2026-12-26): kijkt alleen mee. Bewaart het begrensde P1-verloop van één
    elektrische kachel en geeft op verzoek de geleerde waarde. Het stuurt niets aan; de regeling
    gebruikt het ingestelde vermogen tot de eigenaar de geleerde waarde zelf overneemt.
    """

    def __init__(self, max_samples=MAX_OBSERVED_SAMPLES):
        self._samples = deque(maxlen=max_samples)

    def add(self, when, p1_watts, relay_on):
        """Eén waarneming: het tijdstip (s), het P1-vermogen (W) en of het relais aan staat."""
        if p1_watts is None:
            return
        self._samples.append((float(when), float(p1_watts), bool(relay_on)))

    def estimate(self):
        """De huidige schatting (zie learned_watts), of None als er nog niets te meten is."""
        if len(self._samples) < MIN_READINGS:
            return None
        return learned_watts(step_estimates(list(self._samples)))
