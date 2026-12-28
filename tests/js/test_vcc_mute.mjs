// Pure, DOM-free tests for the mute helpers (custom_components/.../frontend/vcc-mute.js).
// Run with: node tests/js/test_vcc_mute.mjs (no framework, no build step).
import assert from "node:assert/strict";
import { loadMuted, pruneMuted, saveMuted, splitMuted, MUTE_STORAGE_KEY } from "../../custom_components/virtual_climate_controller/frontend/vcc-mute.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const memory = () => {
  const data = new Map();
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
};

test("a broken or missing store means nothing is muted", () => {
  assert.deepEqual(loadMuted({ getItem: () => "geen json{" }), {});
  assert.deepEqual(loadMuted({ getItem: () => null }), {});
  assert.deepEqual(loadMuted({ getItem: () => { throw new Error("blocked"); } }), {});
});

test("a mute round-trips through the store", () => {
  const store = memory();
  saveMuted({ "unreach:sensor.x": true }, store);
  assert.deepEqual(loadMuted(store), { "unreach:sensor.x": true });
  assert.ok(store.getItem(MUTE_STORAGE_KEY));
});

test("a mute whose notice is gone is dropped, so a new fault shows again", () => {
  const muted = { "unreach:a": true, "temp:hal": true };
  const stillThere = new Set(["unreach:a"]);
  assert.deepEqual(pruneMuted(muted, stillThere), { "unreach:a": true });
});

test("splitMuted keeps muted notices apart from the ones still shown", () => {
  const items = [{ key: "temp:hal" }, { key: "unreach:a" }];
  const { shown, hidden } = splitMuted(items, { "unreach:a": true });
  assert.deepEqual(shown.map((i) => i.key), ["temp:hal"]);
  assert.deepEqual(hidden.map((i) => i.key), ["unreach:a"]);
});

console.log(`klaar: ${passed} tests groen`);
