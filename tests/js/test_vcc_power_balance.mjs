// Pure, DOM-vrije tests voor powerBalance (custom_components/.../frontend/vcc-power-balance.js).
// Run with: node tests/js/test_vcc_power_balance.mjs (geen framework, geen build).
import assert from "node:assert/strict";
import { powerBalance } from "../../custom_components/virtual_climate_controller/frontend/vcc-power-balance.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const sumPct = (segments) => segments.reduce((s, x) => s + x.pct, 0);
const heater = (name, nowWatts, extra = {}) => ({ name, room: "Keuken", stand: "medium", nowWatts, allowanceWatts: null, limit: null, ...extra });

test("zonder huismaximum: geen balk, wel het gebruik", () => {
  const b = powerBalance({ maxWatts: null, heaters: [heater("A", 1200), heater("B", 800)] });
  assert.equal(b.max, null);
  assert.equal(b.used, 2000);
  assert.equal(b.free, null);
  assert.deepEqual(b.segments, []);
});

test("0 of een negatief maximum telt als geen maximum", () => {
  assert.equal(powerBalance({ maxWatts: 0, heaters: [] }).max, null);
  assert.equal(powerBalance({ maxWatts: -5, heaters: [] }).max, null);
});

test("de rest van het huis staat na de kachels en telt mee", () => {
  const b = powerBalance({ maxWatts: 10000, otherWatts: 3000, heaters: [heater("A", 2000)] });
  assert.equal(b.used, 2000);
  assert.equal(b.total, 5000);
  assert.equal(b.free, 5000);
  assert.deepEqual(b.segments.map((x) => [x.kind, x.pct]), [["heater", 20], ["other", 30], ["free", 50]]);
  assert.equal(powerBalance({ maxWatts: 4000, otherWatts: 3000, heaters: [heater("A", 2000)] }).over, true);
});

test("kachels en het vrije deel vullen samen de balk", () => {
  const b = powerBalance({ maxWatts: 22000, heaters: [heater("A", 1200), heater("B", 800)] });
  assert.equal(b.used, 2000);
  assert.equal(b.free, 20000);
  assert.deepEqual(b.segments.map((s) => s.kind), ["heater", "heater", "free"]);
  assert.ok(Math.abs(sumPct(b.segments) - 100) < 1e-9);
  assert.ok(Math.abs(b.segments[0].pct - (1200 / 22000) * 100) < 1e-9);
  assert.equal(b.over, false);
});

test("een kachel die niets gebruikt krijgt geen segment", () => {
  const b = powerBalance({ maxWatts: 22000, heaters: [heater("uit", 0), heater("aan", 1200)] });
  assert.deepEqual(b.segments.filter((s) => s.kind === "heater").map((s) => s.name), ["aan"]);
});

test("boven het maximum: geen vrij deel, de balk klopt nog op het gebruik", () => {
  const b = powerBalance({ maxWatts: 2000, heaters: [heater("A", 1500), heater("B", 1500)] });
  assert.equal(b.over, true);
  assert.equal(b.free, 0);
  assert.equal(b.segments.some((s) => s.kind === "free"), false);
  assert.ok(Math.abs(sumPct(b.segments) - 100) < 1e-9);
});

test("de volgorde van de kachels blijft die van de prioriteit", () => {
  const b = powerBalance({ maxWatts: 22000, heaters: [heater("eerste", 800), heater("tweede", 1200), heater("derde", 0)] });
  assert.deepEqual(b.rows.map((r) => r.name), ["eerste", "tweede", "derde"]);
  assert.deepEqual(b.segments.filter((s) => s.kind === "heater").map((s) => s.name), ["eerste", "tweede"]);
});

test("ontbrekende of ongeldige watt-waarden tellen als 0", () => {
  const b = powerBalance({ maxWatts: 22000, heaters: [heater("A", undefined), heater("B", NaN), heater("C", -300)] });
  assert.equal(b.used, 0);
  assert.equal(b.free, 22000);
});

console.log(`${passed} tests ok`);

import { heaterTrack } from "../../custom_components/virtual_climate_controller/frontend/vcc-power-balance.js";

test("de balk van een kachel: nu en mag-nu-max op de eigen schaal", () => {
  assert.deepEqual(heaterTrack({ nowWatts: 1000, allowanceWatts: 1500, highWatts: 2000 }), { nowPct: 50, allowPct: 75 });
});

test("zonder toekenning: geen markering", () => {
  assert.deepEqual(heaterTrack({ nowWatts: 800, allowanceWatts: null, highWatts: 2000 }), { nowPct: 40, allowPct: null });
  assert.equal(heaterTrack({ nowWatts: 0, allowanceWatts: undefined, highWatts: 2000 }).allowPct, null);
});

test("boven de schaal blijft binnen 0-100 %", () => {
  assert.deepEqual(heaterTrack({ nowWatts: 3000, allowanceWatts: 9000, highWatts: 2000 }), { nowPct: 100, allowPct: 100 });
  assert.deepEqual(heaterTrack({ nowWatts: -50, allowanceWatts: -10, highWatts: 2000 }), { nowPct: 0, allowPct: 0 });
});

test("zonder vermogen op Hoog: geen schaal", () => {
  assert.deepEqual(heaterTrack({ nowWatts: 800, allowanceWatts: 900, highWatts: 0 }), { nowPct: 0, allowPct: null });
});

console.log("heaterTrack ok");

import { setupGaps } from "../../custom_components/virtual_climate_controller/frontend/vcc-power-balance.js";

test("alles ingesteld: geen meldingen", () => {
  const gaps = setupGaps({ houseMaxWatts: 22000, heaters: [{ name: "A", room: "Keuken", highWatts: 2000 }], roomMaxByRoom: { Keuken: 3600 } });
  assert.deepEqual(gaps, []);
});

test("huismaximum niet ingesteld geeft één melding", () => {
  const gaps = setupGaps({ houseMaxWatts: 0, heaters: [], roomMaxByRoom: {} });
  assert.deepEqual(gaps, [{ kind: "house" }]);
});

test("ruimte zonder maximum: één melding per ruimte met kachels, niet per kachel", () => {
  const gaps = setupGaps({ houseMaxWatts: 22000, heaters: [
    { name: "A", room: "Keuken", highWatts: 2000 }, { name: "B", room: "Keuken", highWatts: 2000 },
    { name: "C", room: "Hal", highWatts: 2000 }], roomMaxByRoom: { Keuken: 3600 } });
  assert.deepEqual(gaps, [{ kind: "room", room: "Hal" }]);
});

test("kachel zonder vermogen op Hoog: melding, ook al is de ruimte ingesteld", () => {
  const gaps = setupGaps({ houseMaxWatts: 22000, heaters: [{ name: "A", room: "Keuken", highWatts: null }], roomMaxByRoom: { Keuken: 3600 } });
  assert.deepEqual(gaps, [{ kind: "high", name: "A" }]);
});

console.log("setupGaps ok");

{
  const { barShade } = await import("../../custom_components/virtual_climate_controller/frontend/vcc-power-balance.js");
  assert.equal(barShade(0, 10), "color-mix(in srgb, var(--vcc-power) 45%, #fff)", "the bar starts light");
  assert.equal(barShade(9, 10), "color-mix(in srgb, var(--vcc-power) 50%, #000)", "and ends dark");
  assert.ok(barShade(0, 1).includes("var(--vcc-power)"));
  console.log("ok - vermogensbalk van licht naar donker");
}

{
  // Vastgehouden na een piek: telt niet als vrij, staat tussen de rest van het huis en vrij.
  const b = powerBalance({ maxWatts: 10000, otherWatts: 1000, heldWatts: 3000, heaters: [heater("A", 2000)] });
  assert.equal(b.total, 6000);
  assert.equal(b.free, 4000);
  assert.deepEqual(b.segments.map((x) => [x.kind, x.watts]), [["heater", 2000], ["other", 1000], ["held", 3000], ["free", 4000]]);
}
console.log("ok - vastgehouden vermogen");

