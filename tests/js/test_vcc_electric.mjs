// Pure, DOM-free tests for vcc-electric.js (bouwplan V34): de kachelkaart van Huis.
// Run with: node tests/js/test_vcc_electric.mjs
import assert from "node:assert/strict";
import { standPercent, electricSummary, meterFraction } from "../../custom_components/virtual_climate_controller/frontend/vcc-electric.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const STAGE = { power_low: 40, power_medium: 60 };

test("percentage per stand; onbekend voor een onbekende stand", () => {
  assert.equal(standPercent("off", 40, 60), 0);
  assert.equal(standPercent("low", 40, 60), 40);
  assert.equal(standPercent("medium", 40, 60), 60);
  assert.equal(standPercent("high", 40, 60), 100);
  assert.equal(standPercent("medium", 40, null), null);
  assert.equal(standPercent("weird", 40, 60), null);
});

test("kachels aan, vermogen nu en totaal bij twee bekende kachels", () => {
  const s = electricSummary([
    { name: "Eurom woonkamer", stage: "high", ...STAGE, power_high_watts: 2000 },
    { name: "Eurom slaapkamer", stage: "off", ...STAGE, power_high_watts: 1000 },
  ], { max_power_watts: 3000, p1_power: 2400 });
  assert.equal(s.total, 2);
  assert.equal(s.onCount, 1);
  assert.equal(s.nowWatts, 2000);
  assert.equal(s.nowComplete, true);
  assert.equal(s.highTotalWatts, 3000);
  assert.deepEqual(s.unknown, []);
  assert.equal(s.freeWatts, 600, "huisgrens min P1");
});

test("vermogen nu telt de stand mee, niet alleen aan of uit", () => {
  const s = electricSummary([{ name: "k", stage: "medium", ...STAGE, power_high_watts: 2000 }], {});
  assert.equal(s.nowWatts, 1200);
});

test("een kachel zonder Vermogen op Hoog is onbekend: geen schatting", () => {
  const s = electricSummary([
    { name: "Eurom bijkeuken", stage: "high", ...STAGE, power_high_watts: null },
    { name: "Eurom hal", stage: "low", ...STAGE, power_high_watts: 1500 },
  ], { max_power_watts: 3000 });
  assert.deepEqual(s.unknown, ["Eurom bijkeuken"]);
  assert.equal(s.highTotalWatts, 1500, "onbekende kachel telt niet mee in het totaal");
  assert.equal(s.nowWatts, 600, "alleen de bekende kachel telt mee in vermogen nu");
  assert.equal(s.nowComplete, false);
});

test("nul is ook onbekend (niet ingevuld)", () => {
  const s = electricSummary([{ name: "k", stage: "high", ...STAGE, power_high_watts: 0 }], {});
  assert.deepEqual(s.unknown, ["k"]);
  assert.equal(s.nowWatts, null);
  assert.equal(s.highTotalWatts, null);
});

test("zonder P1-meting of huisgrens geen ruimte over, wel de andere getallen", () => {
  const s = electricSummary([{ name: "k", stage: "high", ...STAGE, power_high_watts: 2000 }], { max_power_watts: 3000 });
  assert.equal(s.freeWatts, null);
  assert.equal(s.maxWatts, 3000);
  assert.equal(s.p1Watts, null);
  const s2 = electricSummary([{ name: "k", stage: "high", ...STAGE, power_high_watts: 2000 }], { p1_power: 900 });
  assert.equal(s2.freeWatts, null, "zonder huisgrens is er geen ruimte om te berekenen");
});

test("een leeg huis: geen totalen", () => {
  const s = electricSummary([], {});
  assert.equal(s.total, 0);
  assert.equal(s.nowWatts, null);
  assert.equal(s.nowComplete, false);
  assert.equal(electricSummary(undefined, undefined).total, 0);
});

// De meter: verhouding P1 tot het huismaximum, begrensd op 0 tot 1; zonder gegevens niets.
passed++;
assert.equal(meterFraction(3000, 6000), 0.5);
assert.equal(meterFraction(9000, 6000), 1);
assert.equal(meterFraction(-200, 6000), 0);
assert.equal(meterFraction(null, 6000), null);
assert.equal(meterFraction(3000, null), null);
assert.equal(meterFraction(3000, 0), null);

console.log(`${passed} tests passed`);
