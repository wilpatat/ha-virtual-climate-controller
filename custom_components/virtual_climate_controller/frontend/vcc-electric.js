// Pure logic for the Huis-kaart "Elektrische verwarming" (bouwplan V34, besloten 23-12: kachels
// aan, vermogen nu, totaal kachelvermogen in huis, huisgrens en met P1 de ruimte die er nog
// over is). Geen DOM, geen vertaling: getest in tests/js/test_vcc_electric.mjs.
//
// Vermogen per kachel = Vermogen op Hoog (power_high_watts) x het percentage van de stand
// (uit, Low, Medium, High). Een kachel zonder ingevuld Vermogen op Hoog telt als ONBEKEND: er
// wordt niets geschat. De totalen tellen alleen de bekende kachels mee, en de kaart zegt erbij
// hoeveel er onbekend zijn en welke.

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

// Het percentage van de stand; null als het percentage voor die stand niet bekend is.
export function standPercent(stage, low, medium) {
  if (stage === "high") return 100;
  if (stage === "medium") return num(medium);
  if (stage === "low") return num(low);
  if (stage === "off" || stage == null) return 0;
  return null;
}

// heaters: [{ name, stage, power_low, power_medium, power_high_watts }] (alleen stage-apparaten).
// house:   { max_power_watts, p1_power } (p1 in W; null als er geen P1-meting is).
export function electricSummary(heaters, house) {
  const list = Array.isArray(heaters) ? heaters : [];
  const h = house || {};
  let onCount = 0;
  let nowWatts = 0;
  let nowKnown = 0;
  let highTotal = 0;
  let highKnown = 0;
  const unknown = [];
  for (const x of list) {
    const high = num(x.power_high_watts);
    const on = x.stage && x.stage !== "off";
    if (on) onCount += 1;
    if (high == null || high <= 0) {
      unknown.push(x.name ?? "–");
      continue;
    }
    highTotal += high;
    highKnown += 1;
    const pct = standPercent(x.stage, x.power_low, x.power_medium);
    if (pct != null) {
      nowWatts += (high * pct) / 100;
      nowKnown += 1;
    }
  }
  const maxWatts = num(h.max_power_watts);
  const p1 = num(h.p1_power);
  return {
    total: list.length,
    onCount,
    // Een deelsom als niet elke kachel meetelt; nowComplete zegt of het de hele som is.
    nowWatts: nowKnown === 0 ? null : Math.round(nowWatts),
    nowComplete: list.length > 0 && nowKnown === list.length,
    highTotalWatts: highKnown === 0 ? null : Math.round(highTotal),
    unknown,
    maxWatts,
    p1Watts: p1,
    // Ruimte die er op de huisgrens nog over is, alleen met een grens én een P1-meting.
    freeWatts: maxWatts != null && p1 != null && maxWatts > 0 ? Math.round(maxWatts - p1) : null,
  };
}

// Stand van de elektra-meter als deel van het huismaximum (0 tot 1), net als de balk van het CV-overzicht
// een percentage van het maximum is. Geen P1-meting of geen maximum: null, de meter blijft leeg.
export function meterFraction(p1, maxWatts) {
  const p = Number(p1), m = Number(maxWatts);
  if (p1 == null || maxWatts == null || !Number.isFinite(p) || !Number.isFinite(m) || m <= 0) return null;
  return Math.max(0, Math.min(1, p / m));
}
