"""Huis-energie stap 3: Eurom-terugschakelvolgorde bij stroomoverbelasting (zie
docs/design/cv-ketelsturing-opentherm.md's Beslissing 10 en "Huis-energie"-sectie).

Pure rantsoenering: gegeven een maximum vermogen (Watt) en een lijst aanvragen met
elk een prioriteit, krijgt de laagste prioriteit (= eerst) zijn volle aanvraag,
en wordt de rest afgeknot op wat nog over is. Geen limiet (None) betekent dat
iedereen zijn volle aanvraag krijgt - de veilige default totdat de eigenaar een
echt maximum instelt, nooit een geraden ampèragewaarde.
"""


def allocate_house_power(requests, house_max_watts):
    """requests: iterable of (key, priority, requested_watts). Lower priority
    goes first and is granted in full before a higher-numbered one; equal
    priority is granted in the order given (stable sort), same "no-op at equal
    priority" shape as Room.allocate()/House.allocate() elsewhere.

    Returns a dict key -> allowed_watts (<= requested_watts for that key).
    """
    requests = list(requests)
    if house_max_watts is None:
        return {key: requested for key, _priority, requested in requests}

    allowed = {}
    used = 0.0
    for key, _priority, requested in sorted(requests, key=lambda r: r[1]):
        headroom = max(0.0, house_max_watts - used)
        granted = min(requested, headroom)
        allowed[key] = granted
        used += granted
    return allowed
