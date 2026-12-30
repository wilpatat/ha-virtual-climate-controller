// Pure logic for the Regelpad in twee lagen (bouwplan V32, besloten 23-12 door de eigenaar):
// het rekenpad van een ruimte is één keer Meten en Beslissen (de ruimte leert ook), en per
// apparaat Mengen, Uitvoeren en Effect. Dit bestand haalt de getallen uit de beslissing van
// learning.py (update_decision) en uit de paneelstatus van het apparaat, zonder DOM en zonder
// vertaling: het paneel zet de labels er zelf omheen (t()/T`` in vcc-panel-dev.js).
//
// Niets wordt verzonnen: een ontbrekend veld is null, en het paneel toont dan "–".
// Getest in tests/js/test_vcc_regelpad.mjs.

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v) => (typeof v === "string" && v !== "" ? v : null);

// De redenen die learning.py en core/band.py meegeven, zijn Engelse zinnen met getallen. Het
// paneel moet ze in NL en EN tonen, dus worden ze hier omgezet naar een code met de waarden.
// Wat niet herkend wordt, blijft als tekst staan (code "other"): liever ruw dan verzonnen.
export function parseBandReason(text) {
  if (typeof text !== "string" || text === "") return null;
  if (text === "at or above target") return { code: "atTarget" };
  let m = text.match(/^shortfall (-?[\d.]+) below restart (-?[\d.]+)$/);
  if (m) return { code: "restart", delta: Number(m[1]), hysteresis: Number(m[2]) };
  m = text.match(/^shortfall (-?[\d.]+) with thresholds medium (-?[\d.]+), high (-?[\d.]+), hysteresis (-?[\d.]+); was (\w+)$/);
  if (m) return { code: "thresholds", delta: Number(m[1]), medium: Number(m[2]), high: Number(m[3]), hysteresis: Number(m[4]), was: m[5] };
  m = text.match(/^manual stage (\w+)$/);
  if (m) return { code: "manual", stage: m[1] };
  return { code: "other", text };
}

export function parseMixReason(text) {
  if (typeof text !== "string" || text === "") return null;
  if (text === "mixed") return { code: "mixed" };
  if (text === "band says off; learned share continues near target") return { code: "bandOffLearned" };
  if (text === "band says off; off stays off") return { code: "bandOffStays" };
  return { code: "other", text };
}

// Ruimte, één keer. Meten: wat VCC van de kamer weet en hoeveel er aan het doel ontbreekt.
// Beslissen: wat het bandadvies (vaste bandgrenzen) en het geleerde advies zeggen.
export function roomLayers(decision) {
  const d = decision || {};
  return {
    meten: {
      room: num(d.room),
      roomSource: str(d.room_source),
      outdoor: num(d.outdoor),
      target: num(d.target),
      shortfall: num(d.shortfall),
    },
    beslissen: {
      bandStage: str(d.band_stage),
      band: num(d.band),
      bandReason: parseBandReason(d.band_reason),
      learned: num(d.learned),
      base: num(d.base),
      baseSource: str(d.base_source),
      correction: num(d.correction),
      slow: num(d.slow),
    },
  };
}

// Per apparaat. Mengen: hoeveel van het geleerde advies meetelt (ingrijpfactor) en wat dat
// per saldo gevraagd wordt. Uitvoeren: de stand die daaruit komt, en of het geleerde of het
// bandadvies is toegepast. Effect: wat het apparaat daarvan terugmeldt.
// state: de paneelstatus van het apparaat (panel/state); decision: state.decision.
export function deviceLayers(decision, state) {
  const d = decision || {};
  const s = state || {};
  return {
    mengen: {
      intervention: num(d.intervention),
      band: num(d.band),
      learned: num(d.learned),
      requested: num(d.requested),
      mixReason: parseMixReason(d.mix_reason),
    },
    uitvoeren: {
      stage: str(s.actual_power),
      applied: str(d.applied),
      plan: str(d.plan),
      restSeconds: num(d.rest_seconds),
      // Een object (waarom de vermogensgrens deze kachel lager houdt), of null.
      powerLimit: d.power_limit && typeof d.power_limit === "object" ? d.power_limit : null,
    },
    effect: {
      allocated: num(d.allocated),
      houseAllocated: num(d.house_allocated),
      lastAction: str(s.reason) || str(s.last_action) || str(s.status),
    },
  };
}

// De ruimtelaag komt uit het eerste apparaat met een beslissing. Een ruimte met meerdere
// apparaten deelt dezelfde kamermeting; het bandadvies hangt wel af van de stand van het
// apparaat, en dat staat per apparaat in Mengen, dus daar gaat niets verloren.
export function firstDecision(states) {
  for (const s of states) {
    if (s && !s.error && s.decision && Object.keys(s.decision).length) return s.decision;
  }
  return null;
}

// V33 (eigenaar, 24-12): de ingrijpfactor toont de ruimte alleen waar hij echt iets doet.
// Bij een CV-kraan of CV-thermostaat stuurt hij de voorsprong (anticipatie) mee, in elke
// werkwijze: de vraag uit learning.py's mix voedt controller.py's _anticipation_boost.
// Bij een elektrische kachel doet hij alleen iets in de lerende werkwijze (learning.py's
// learning_active); in de bandwerkwijze schakelt de bandregeling alleen.
export function interventionRelevant(room) {
  const devices = room?.devices || [];
  if (devices.some((d) => d.backend_kind === "cv_zone" || d.backend_kind === "setpoint")) return true;
  return devices.some((d) => d.backend_kind === "stage") && room?.settings?.strategy !== "band";
}

// V37 (bouwplan, 24-12): de radiatoren zonder kraan in een ruimte, als lijst van namen. Alleen
// wat echt is opgeslagen (room.settings.radiators_no_valve); ontbreekt het, dan is het [].
// Sinds de huisinstellingen (per HA-ruimte, `houseMap`) ook ruimtes zonder VCC-apparaat: de lijst van de
// ruimte zelf en wat het huis voor die HA-ruimte (`key`, het area_id) bewaart, samen zonder dubbelen.
export function noValveRadiators(room, houseMap, key = room?.key) {
  const own = Array.isArray(room?.settings?.radiators_no_valve) ? room.settings.radiators_no_valve : [];
  const shared = houseMap && key != null && Array.isArray(houseMap[key]) ? houseMap[key] : [];
  return [...new Set([...own, ...shared])].filter((n) => typeof n === "string" && n !== "");
}
// Per apparaat, zonder grafiek (24-12, eigenaar: wil zien welke invloed elk apparaat heeft):
// wat dit apparaat aan de ruimte vraagt (requested), wat het na voorrang van een ander apparaat
// in dezelfde ruimte nog krijgt (allocated), en welke stand het nu krijgt. Dat zijn getallen
// per apparaat; de geleerde lijn is per ruimte en staat daarom niet hier.
export function deviceInfluence(decision, state) {
  const d = decision || {};
  const s = state || {};
  const requested = num(d.requested);
  const allocated = num(d.allocated);
  return {
    requested,
    allocated,
    reduced: requested !== null && allocated !== null && allocated < requested,
    stage: str(d.stage) || str(s.actual_power),
  };
}
// Optimalisatie-kaart (V31, variant A, 24-12): de stip per buitentemperatuurband groeit met het
// aantal periodes waarop het getal rust, met een plafond. Een band met minder dan FEW_PERIODS
// periodes krijgt een stippellijn-ring en de tekst "weinig periodes".
export const FEW_PERIODS = 3;
export function lossDotRadius(periods) {
  const w = Number(periods);
  if (!(w > 0)) return 3;
  return 3 + Math.min(8, 2 * Math.sqrt(w));
}
export function fewPeriods(periods) {
  return Number(periods) < FEW_PERIODS;
}
