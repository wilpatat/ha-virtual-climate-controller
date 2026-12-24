// Pure, DOM-free tests for vcc-regelpad.js (bouwplan V32): de twee lagen van het Regelpad.
// Run with: node tests/js/test_vcc_regelpad.mjs
import assert from "node:assert/strict";
import { roomLayers, deviceLayers, firstDecision, parseBandReason, parseMixReason, interventionRelevant } from "../../custom_components/virtual_climate_controller/frontend/vcc-regelpad.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const DECISION = {
  room: 19.2, room_source: "estimate", outdoor: 4, target: 21, shortfall: 1.8,
  band_stage: "medium", band: 60, band_reason: "shortfall 1.80 with thresholds medium 1.00, high 2.50, hysteresis 0.20; was off",
  learned: 75, base: 40.5, base_source: "learned", correction: 12, slow: 3, learned_minus_band: 15,
  intervention: 50, requested: 68, mix_reason: "mixed",
  applied: "learning", plan: "Medium 3 min", rest_seconds: 120, power_limit: null,
  allocated: 40, house_allocated: 35, stage: "medium",
};

test("ruimte: Meten en Beslissen komen uit de beslissing, zonder verzonnen velden", () => {
  const r = roomLayers(DECISION);
  assert.deepEqual(r.meten, { room: 19.2, roomSource: "estimate", outdoor: 4, target: 21, shortfall: 1.8 });
  assert.equal(r.beslissen.band, 60);
  assert.equal(r.beslissen.learned, 75);
  assert.equal(r.beslissen.bandStage, "medium");
  assert.equal(r.beslissen.base, 40.5);
  assert.equal(r.beslissen.correction, 12);
});

test("ontbrekende beslissing levert alleen null, niets gokken", () => {
  const r = roomLayers({});
  assert.equal(r.meten.room, null);
  assert.equal(r.beslissen.learned, null);
  assert.equal(roomLayers(undefined).meten.target, null);
});

test("niet-getallen en lege tekst tellen als ontbrekend", () => {
  const r = roomLayers({ room: "warm", shortfall: NaN, band_reason: "" });
  assert.equal(r.meten.room, null);
  assert.equal(r.meten.shortfall, null);
  assert.equal(r.beslissen.bandReason, null);
});

test("apparaat: Mengen, Uitvoeren en Effect", () => {
  const d = deviceLayers(DECISION, { actual_power: "medium", reason: "op doel", last_action: "stand gezet", status: "ok" });
  assert.deepEqual(d.mengen, { intervention: 50, band: 60, learned: 75, requested: 68, mixReason: { code: "mixed" } });
  assert.equal(d.uitvoeren.stage, "medium");
  assert.equal(d.uitvoeren.applied, "learning");
  assert.equal(d.uitvoeren.restSeconds, 120);
  assert.equal(d.uitvoeren.powerLimit, null);
  const limit = { reason: "house", max_watts: 3000 };
  assert.equal(deviceLayers({ power_limit: limit }, {}).uitvoeren.powerLimit, limit);
  assert.equal(deviceLayers({ power_limit: "tekst" }, {}).uitvoeren.powerLimit, null, "alleen een object telt");
  assert.equal(d.effect.allocated, 40);
  assert.equal(d.effect.houseAllocated, 35);
  assert.equal(d.effect.lastAction, "op doel", "reden wint van de laatste actie");
});

test("Effect valt terug op laatste actie en status, en daarna op null", () => {
  assert.equal(deviceLayers({}, { last_action: "stand gezet", status: "ok" }).effect.lastAction, "stand gezet");
  assert.equal(deviceLayers({}, { status: "ok" }).effect.lastAction, "ok");
  assert.equal(deviceLayers({}, {}).effect.lastAction, null);
});

test("een kraan of CV-thermostaat heeft geen stand: Uitvoeren.stage blijft null", () => {
  assert.equal(deviceLayers(DECISION, { actual_power: undefined }).uitvoeren.stage, null);
});

test("bandreden uit core/band.py worden codes met hun getallen", () => {
  assert.deepEqual(parseBandReason("at or above target"), { code: "atTarget" });
  assert.deepEqual(parseBandReason("shortfall 0.45 below restart 0.20"), { code: "restart", delta: 0.45, hysteresis: 0.2 });
  assert.deepEqual(parseBandReason("shortfall -0.30 with thresholds medium 1.00, high 2.50, hysteresis 0.20; was low"),
    { code: "thresholds", delta: -0.3, medium: 1, high: 2.5, hysteresis: 0.2, was: "low" });
  assert.deepEqual(parseBandReason("manual stage high"), { code: "manual", stage: "high" });
  assert.deepEqual(parseBandReason("iets nieuws"), { code: "other", text: "iets nieuws" }, "onbekend blijft ruwe tekst");
  assert.equal(parseBandReason(""), null);
  assert.equal(parseBandReason(undefined), null);
});

test("mengreden uit core/learn.py wordt een code", () => {
  assert.deepEqual(parseMixReason("mixed"), { code: "mixed" });
  assert.deepEqual(parseMixReason("band says off; learned share continues near target"), { code: "bandOffLearned" });
  assert.deepEqual(parseMixReason("band says off; off stays off"), { code: "bandOffStays" });
  assert.deepEqual(parseMixReason("andere"), { code: "other", text: "andere" });
  assert.equal(parseMixReason(null), null);
});

test("firstDecision slaat fouten en lege beslissingen over", () => {
  assert.equal(firstDecision([]), null);
  assert.equal(firstDecision([{ error: "x" }, { decision: {} }, undefined]), null);
  assert.equal(firstDecision([{ decision: {} }, { decision: DECISION }]), DECISION);
});

test("ingrijpfactor wordt alleen getoond waar hij echt iets doet (V33, 24-12)", () => {
  const stage = { backend_kind: "stage" };
  const cv = { backend_kind: "cv_zone" };
  const sp = { backend_kind: "setpoint" };
  // CV-kraan of thermostaat: altijd, ook in de bandwerkwijze (de voorsprong telt mee).
  assert.equal(interventionRelevant({ devices: [cv], settings: { strategy: "band" } }), true);
  assert.equal(interventionRelevant({ devices: [sp], settings: {} }), true);
  // Kachel: alleen in de lerende werkwijze (geen strategie gezet telt als lerend, zoals de kaart).
  assert.equal(interventionRelevant({ devices: [stage], settings: { strategy: "learning" } }), true);
  assert.equal(interventionRelevant({ devices: [stage], settings: {} }), true);
  assert.equal(interventionRelevant({ devices: [stage], settings: { strategy: "band" } }), false);
  // Gemengde ruimte: één CV-apparaat is genoeg.
  assert.equal(interventionRelevant({ devices: [stage, cv], settings: { strategy: "band" } }), true);
  assert.equal(interventionRelevant({ devices: [], settings: {} }), false);
  assert.equal(interventionRelevant(null), false);
});

console.log(`${passed} tests passed`);
