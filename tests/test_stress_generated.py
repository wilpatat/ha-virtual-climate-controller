"""Gegenereerde stresstest van de pure rekenkern (load balancing en leren): 5000 gevallen.

Elk geval is één willekeurige invoer met een vaste seed (dus herhaalbaar). Er wordt niets met Home
Assistant gedaan; de test controleert invarianten die voor elke invoer moeten gelden, en
vergelijkt de schakelbeslissing met een tweede, eenvoudige uitwerking van dezelfde regel.

Verdeling: toewijzing 2000, huisgrens-verdeling 1000, aan/uit-beslissing 500, toekenning 500,
leren (learned_watts) 500, relais-waarnemer 500. Een fout hier is een echte fout in de rekenkern.
"""
import os
import random
import statistics

import pytest

from custom_components.virtual_climate_controller.core.power_allocation import allocate_house_power
from custom_components.virtual_climate_controller.core.power_limit import (
    allowance,
    electric_claims_power,
    electric_within_budgets,
    granted_for,
)
from custom_components.virtual_climate_controller.core.relay_learning import (
    MAX_SPREAD_FRACTION,
    MIN_STEPS,
    RelayObserver,
    learned_watts,
)

EPS = 1e-6

# Startnummer van de seeds. Standaard 0 (herhaalbaar). Een lange looptijd geeft elke ronde een
# andere startwaarde (VCC_STRESS_SEED_BASE), zodat er steeds nieuwe gevallen gedraaid worden.
SEED_BASE = int(os.environ.get("VCC_STRESS_SEED_BASE", "0"))


def _seeds(count):
    return range(SEED_BASE, SEED_BASE + count)


def _random_requests(rng, max_items=8):
    count = rng.randint(0, max_items)
    requests = []
    for index in range(count):
        priority = rng.randint(0, 3)
        requested = rng.choice([0.0, rng.uniform(0, 3000), rng.uniform(0, 9000)])
        requests.append((f"k{index}", priority, requested))
    return requests


# --- toewijzing: allocate_house_power (2000 gevallen) ------------------------------------------

@pytest.mark.parametrize("seed", _seeds(2000))
def test_allocation_invariants(seed):
    rng = random.Random(seed)
    requests = _random_requests(rng)
    house_max = rng.choice([None, 0.0, rng.uniform(0, 8000)])
    allowed = allocate_house_power(requests, house_max)
    assert set(allowed) == {key for key, _p, _r in requests}

    if house_max is None:
        for key, _p, requested in requests:
            assert allowed[key] == requested
        return

    total = sum(allowed.values())
    assert total <= house_max + EPS, "de toewijzing gaat over het maximum"
    for key, _p, requested in requests:
        assert -EPS <= allowed[key] <= requested + EPS, "nooit meer dan gevraagd, nooit negatief"
    if sum(r for _k, _p, r in requests) <= house_max + EPS:
        for key, _p, requested in requests:
            assert abs(allowed[key] - requested) <= EPS, "alles past: iedereen krijgt zijn volle vraag"

    # Prioriteit: zodra een hogere prioriteit (lager getal) iets tekortkomt, krijgt een lagere niets.
    tiers = {}
    for key, priority, requested in requests:
        tiers.setdefault(priority, []).append((key, requested))
    short_level = None
    for priority in sorted(tiers):
        grants = [allowed[k] for k, _r in tiers[priority]]
        if short_level is not None:
            assert all(g <= EPS for g in grants), "een lagere prioriteit krijgt niets zolang een hogere tekortkomt"
        if any(allowed[k] < r - EPS for k, r in tiers[priority]):
            short_level = priority

    # Eerlijk binnen één prioriteit (max-min): de tekortkomers krijgen een gelijk deel, en
    # de volledig bediende krijgen niet meer dan dat deel.
    for items in tiers.values():
        short = [(k, r) for k, r in items if allowed[k] < r - EPS]
        if not short:
            continue
        level = allowed[short[0][0]]
        for key, _r in short:
            assert abs(allowed[key] - level) <= 1e-5, "tekortkomers binnen één prioriteit krijgen een gelijk deel"
        for key, requested in items:
            if allowed[key] >= requested - EPS:
                assert allowed[key] <= level + 1e-5, "een volledig bediende krijgt niet meer dan het gelijke deel"

    # Volgorde van de invoer doet er niet toe.
    shuffled = list(requests)
    rng.shuffle(shuffled)
    again = allocate_house_power(shuffled, house_max)
    for key in allowed:
        assert abs(allowed[key] - again[key]) <= 1e-6, "de uitkomst hangt niet van de invoervolgorde af"


# --- huisgrens per kachel: granted_for (1000 gevallen) ------------------------------------------

@pytest.mark.parametrize("seed", _seeds(1000))
def test_granted_for_invariants(seed):
    rng = random.Random(10_000 + seed)
    count = rng.randint(1, 6)
    requests = []
    for index in range(count):
        claimed = rng.uniform(0, 3000)
        requested = rng.uniform(0, 3000)
        requests.append((f"k{index}", rng.randint(0, 3), claimed, requested))
    own = rng.choice(requests)[0]
    budget = rng.uniform(0, 8000)
    result = granted_for(own, requests, budget)
    assert -EPS <= result <= budget + EPS, "een kachel krijgt nooit meer dan het budget"


# --- aan of uit binnen de grenzen: electric_within_budgets (500 gevallen) -----------------------

def _fits_reference(high, own, house, room, margin):
    up = high > own + 1e-9
    if house is not None and high > house - (margin if up else 0.0) + 1e-9:
        return False
    return room is None or high <= room + 1e-9


@pytest.mark.parametrize("seed", _seeds(500))
def test_electric_within_budgets_matches_reference(seed):
    rng = random.Random(20_000 + seed)
    high = rng.uniform(200, 3000)
    own = rng.choice([0.0, high, rng.uniform(0, 3000)])
    house = rng.choice([None, rng.uniform(0, 8000)])
    room = rng.choice([None, rng.uniform(0, 8000)])
    margin = rng.choice([0.0, 200.0])
    chosen, by_house = electric_within_budgets(high, own, house, room, margin)
    assert chosen == _fits_reference(high, own, house, room, margin)
    if not chosen:
        assert by_house or room is not None, "uit zonder grens is niet mogelijk"


# --- toekenning: allowance (500 gevallen) -----------------------------------------------------

@pytest.mark.parametrize("seed", _seeds(500))
def test_allowance_is_the_smallest_limit(seed):
    rng = random.Random(30_000 + seed)
    house = rng.choice([None, rng.uniform(0, 9000)])
    room = rng.choice([None, rng.uniform(0, 9000)])
    got = allowance(house, room)
    limits = [b for b in (house, room) if b is not None]
    assert got == (min(limits) if limits else None)


def test_electric_claims_power_truth_table():
    for action in ("heating", "idle", "off", None, "cooling"):
        for commanded in (True, False):
            for pending in (True, False):
                got = electric_claims_power(action, commanded, pending)
                if action == "heating":
                    assert got is True
                elif action in ("idle", "off"):
                    assert got is pending
                else:
                    assert got is commanded


# --- leren: learned_watts (500 gevallen) ------------------------------------------------------

@pytest.mark.parametrize("seed", _seeds(500))
def test_learned_watts_invariants(seed):
    rng = random.Random(40_000 + seed)
    estimates = [(float(i), rng.uniform(-500, 3000)) for i in range(rng.randint(0, 7))]
    result = learned_watts(estimates)
    values = [w for _t, w in estimates]
    assert result["steps"] == len(values)
    if len(values) < MIN_STEPS:
        assert result["watts"] is None and result["reliable"] is False
        return
    if result["watts"] is not None:
        assert min(values) - 1 <= result["watts"] <= max(values) + 1
        # De betrouwbaarheid wordt op de exacte spreiding bepaald, niet op de afgeronde weergave.
        exact = (max(values) - min(values)) / statistics.median(values)
        assert result["reliable"] == (exact <= MAX_SPREAD_FRACTION)
        assert abs(result["spread_fraction"] - exact) <= 5e-5


def test_learned_watts_just_above_the_limit_is_not_reliable():
    """Regressie (grote run, 13 gevallen): een spreiding van 0,2004 mag niet betrouwbaar heten en moet
    niet als 0,2 worden getoond."""
    result = learned_watts([(0.0, 1000.0), (1.0, 1000.0), (2.0, 1200.4)])
    assert result["steps"] == 3
    assert result["reliable"] is False
    assert result["spread_fraction"] == 0.2004


# --- relais-waarnemer: RelayObserver (500 gevallen) -------------------------------------------

@pytest.mark.parametrize("seed", _seeds(500))
def test_relay_observer_is_bounded_and_consistent(seed):
    rng = random.Random(50_000 + seed)
    limit = rng.choice([10, 50, 200])
    observer = RelayObserver(max_samples=limit)
    when = 0.0
    for _ in range(rng.randint(0, 300)):
        when += rng.uniform(1, 5)
        p1 = rng.choice([None, rng.uniform(0, 20000)])
        observer.add(when, p1, rng.random() < 0.5)
    assert len(observer._samples) <= limit, "het geheugen blijft begrensd"
    estimate = observer.estimate()
    if estimate is None:
        return
    assert estimate["steps"] >= 0
    if estimate["watts"] is not None:
        assert estimate["watts"] > 0 or estimate["reliable"] is False
    if estimate["reliable"]:
        assert estimate["steps"] >= MIN_STEPS
        assert estimate["spread_fraction"] <= MAX_SPREAD_FRACTION
