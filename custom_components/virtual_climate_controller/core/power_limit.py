"""Stroomlimiet (load balancing), puur rekenwerk: geen Home Assistant.

De huisgrens en de ruimtegrens worden over de elektrische kachels verdeeld in
prioriteitsvolgorde (zie core/power_allocation.py voor de rantsoenering). Een kachel vraagt
het grootste van wat hij nu gebruikt en wat hij nu wil, zodat vermogen dat een hogere
prioriteit nodig heeft gereserveerd is voordat een lagere kachel het pakt.

De coördinator (controller.py) haalt de toestand op en geeft die hier door; deze module
rekent alleen. Eurom (eurom.py) weet niets van huis, ruimte of andere kachels.
"""
from .band import stage_percent
from .power_allocation import allocate_house_power


def watts_for_stage(stage, powers, high_watts):
    """Het vermogen van een stand, uit het vermogen op Hoog."""
    return stage_percent(stage, powers) / 100.0 * high_watts


def claimed_watts(claimed_percent, high_watts):
    """Het vermogen dat een kachel nu claimt (gebruikt of gecommandeerd), uit een percentage."""
    return claimed_percent / 100.0 * high_watts


def granted_for(own_key, requests, budget_watts):
    """Hoeveel W de kachel own_key binnen budget_watts mag gebruiken.

    requests: (key, order, claimed_watts, requested_watts) per kachel in de groep, waarbij
    een lagere order een hogere prioriteit is. De eigen kachel vraagt de volle budgetwaarde
    (de ruimte die overblijft na de hogere prioriteiten; een eigen vraag afkappen zou de
    stap-omhoog-marge wegnemen). Lagere prioriteiten komen ná de eigen kachel en veranderen
    dus niets aan dit antwoord.
    """
    asked = [
        (key, order, budget_watts if key == own_key else max(claimed, requested))
        for key, order, claimed, requested in requests
    ]
    return allocate_house_power(asked, budget_watts)[own_key]


def stage_within_budgets(desired, powers, high_watts, own_watts, house_budget, room_budget, margin):
    """De hoogste stand die binnen de grenzen past, en of de huisgrens de gewenste stand tegenhoudt.

    own_watts is wat de kachel nu claimt; opschakelen heeft de margin nodig als de huisgrens
    geldt (P1-ruis), terugschakelen niet. Een budget van None betekent: geen grens.
    Geeft (stand, door_huis) terug; door_huis is True als de huisgrens de gewenste stand tegenhoudt,
    anders de ruimtegrens.
    """
    def watts(stage):
        return watts_for_stage(stage, powers, high_watts)

    def over_house(stage):
        w = watts(stage)
        up = w > own_watts + 1e-9
        return house_budget is not None and w > house_budget - (margin if up else 0.0) + 1e-9

    def fits(stage):
        if over_house(stage):
            return False
        return room_budget is None or watts(stage) <= room_budget + 1e-9

    if fits(desired):
        return desired, False
    chosen = "off"
    for stage in ("high", "medium", "low", "off"):
        if watts(stage) <= watts(desired) and fits(stage):
            chosen = stage
            break
    return chosen, over_house(desired)


def allowance(house_budget, room_budget):
    """Het kleinste van de huis- en ruimtetoekenning; None als er geen grens is."""
    limits = [b for b in (house_budget, room_budget) if b is not None]
    return min(limits) if limits else None
