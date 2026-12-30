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


def stage_levels(levels_watts, own_watts, margin):
    """De kosten van elke stand voor de verdeling in hele stappen, met 0 erbij.

    Een stand die boven wat de kachel nu claimt ligt, kost de opschakelmarge erbij: stage_within_budgets
    eist dat (w + margin <= toekenning). Zo betekent een toekenning die gelijk is aan de kosten van een
    stand, dat die stand ook echt mag.
    """
    costs = {0.0}
    for watts in levels_watts:
        costs.add(watts + margin if watts > own_watts + 1e-9 else watts)
    return sorted(costs)


def requested_cost(own_watts, requested_watts, margin):
    """De kosten van de gevraagde stand, in dezelfde maat als stage_levels (met 0 erbij, de marge erbij
    als de stand boven wat de kachel nu claimt ligt). Zonder dit vraagt een kachel 660 W voor Low, terwijl
    Low 860 W kost met de marge: dan past Low nooit en blijft de hele groep uit (gevonden 27 dec 2026)."""
    return requested_watts + margin if requested_watts > own_watts + 1e-9 else requested_watts


def granted_for(own_key, requests, budget_watts):
    """Hoeveel W de kachel own_key binnen budget_watts mag gebruiken.

    requests: (key, priority, claimed_watts, requested_watts[, levels]) per kachel in de groep, waarbij
    een lager prioriteitsgetal een hogere prioriteit is. De levels (zie stage_levels) laten de verdeling
    in hele stappen doorgaan (core/power_allocation.py). De eigen kachel vraagt de volle
    budgetwaarde: het antwoord is dan wat hij eerlijk krijgt tussen de andere kachels van
    dezelfde prioriteit, na de hogere prioriteiten. Een eigen vraag afkappen zou de
    stap-omhoog-marge wegnemen.
    """
    asked = []
    for item in requests:
        key, order, claimed, requested = item[0], item[1], item[2], item[3]
        want = budget_watts if key == own_key else max(claimed, requested)
        if len(item) > 4:
            asked.append((key, order, want, item[4]))
        else:
            asked.append((key, order, want))
    return allocate_house_power(asked, budget_watts)[own_key]


def stage_within_budgets(desired, powers, high_watts, own_watts, house_budget, room_budget, margin):
    """De hoogste stand die binnen de grenzen past, en of de huisgrens de gewenste stand tegenhoudt.

    own_watts is wat de kachel nu claimt; opschakelen heeft de margin nodig als de huisgrens
    geldt (P1-ruis), terugschakelen niet. Een budget van None betekent: geen grens.
    Geeft (stand, door_huis) terug; door_huis is True als de huisgrens de stand tegenhoudt. Staat de
    ruimtegrens de kachel nog lager dan de huisgrens alleen zou doen, dan is het de ruimtegrens.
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
    house_only = next((stage for stage in ("high", "medium", "low")
                       if watts(stage) <= watts(desired) and not over_house(stage)), "off")
    return chosen, over_house(desired) and watts(chosen) >= watts(house_only)


def electric_claims_power(hvac_action, commanded_on, command_pending_on):
    """Telt het Watt van een elektrische thermostaat nu mee in de huisgrens?

    De thermostaat meldt zelf of zijn relais aan staat (hvac_action "heating"): dat is het
    gemeten verbruik, zonder meter. Staat het relais uit ("idle"/"off"), dan telt niets mee,
    behalve een aan-commando dat nog niet bevestigd is (dan reserveren we het Watt alvast).
    Meldt het apparaat geen hvac_action, dan geldt wat VCC zelf commandeert.
    """
    if hvac_action == "heating":
        return True
    if hvac_action in ("idle", "off"):
        return bool(command_pending_on)
    return bool(commanded_on)


def electric_within_budgets(high_watts, own_watts, house_budget, room_budget, margin):
    """Aan of uit voor een elektrische thermostaat (vloerverwarming), binnen de grenzen.

    Zelfde regels als een kachel (stage_within_budgets), met twee standen: uit (0 W) en aan
    (het eigen vermogen op Hoog). Geeft (aan, door_huis) terug, zoals stage_within_budgets.
    """
    powers = {"off": 0, "high": 100}
    chosen, by_house = stage_within_budgets("high", powers, high_watts, own_watts, house_budget, room_budget, margin)
    return chosen == "high", by_house


def allowance(house_budget, room_budget):
    """Het kleinste van de huis- en ruimtetoekenning; None als er geen grens is."""
    limits = [b for b in (house_budget, room_budget) if b is not None]
    return min(limits) if limits else None
