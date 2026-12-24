// Pure, DOM-free tests for the regelpad-historie (custom_components/.../frontend/panel/path.js).
// Run with: node tests/js/test_vcc_path.mjs (no framework, no build step).
import assert from "node:assert/strict";
import { bundlePath, bundleRoomPath, pathKey } from "../../custom_components/virtual_climate_controller/frontend/panel/path.js";

const rec = (min, stand, note = "", status = "") => ({
  time: new Date(Date.UTC(2026, 11, 24, 10, min)).toISOString(),
  note,
  state: { commanded: stand, status },
});
const SINCE = Date.UTC(2026, 11, 24, 0, 0);

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

test("opeenvolgende records met dezelfde stand worden één blok met begin- en eindtijd", () => {
  const out = bundlePath([rec(0, "low"), rec(1, "low"), rec(2, "low"), rec(3, "high")], "Kachel", SINCE);
  assert.equal(out.length, 2);
  assert.equal(out[0].count, 3);
  assert.equal(out[0].start, Date.UTC(2026, 11, 24, 10, 0));
  assert.equal(out[0].end, Date.UTC(2026, 11, 24, 10, 2));
  assert.equal(out[1].count, 1);
});

test("een wisseling terug naar dezelfde stand begint een nieuw blok", () => {
  const out = bundlePath([rec(0, "low"), rec(1, "high"), rec(2, "low")], "Kachel", SINCE);
  assert.equal(out.length, 3);
});

test("records vóór het venster vallen weg", () => {
  const out = bundlePath([rec(0, "low"), rec(5, "high")], "Kachel", Date.UTC(2026, 11, 24, 10, 3));
  assert.equal(out.length, 1);
  assert.equal(out[0].rec.state.commanded, "high");
});

test("ongeldige tijden worden overgeslagen en breken het blok niet", () => {
  const bad = { time: "geen-tijd", state: { commanded: "low" } };
  const out = bundlePath([rec(0, "low"), bad, rec(1, "low")], "Kachel", SINCE);
  assert.equal(out.length, 1);
  assert.equal(out[0].count, 2);
});

test("notitie en status horen bij de sleutel", () => {
  assert.notEqual(pathKey(rec(0, "low", "a")), pathKey(rec(0, "low", "b")));
  assert.notEqual(pathKey(rec(0, "low", "", "x")), pathKey(rec(0, "low", "", "y")));
});

test("segmenten van meerdere apparaten worden samengevoegd, nieuwste eerst", () => {
  const out = bundleRoomPath([
    { heater: "A", records: [rec(0, "low"), rec(1, "low")] },
    { heater: "B", records: [rec(4, "high")] },
  ], SINCE);
  assert.deepEqual(out.map((s) => s.heater), ["B", "A"]);
});

test("lege of ontbrekende records geven geen blokken", () => {
  assert.deepEqual(bundlePath(undefined, "A", SINCE), []);
  assert.deepEqual(bundleRoomPath([{ heater: "A", records: [] }], SINCE), []);
});

console.log(`klaar: ${passed} tests groen`);
