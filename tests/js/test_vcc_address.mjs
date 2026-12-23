// Pure, DOM-vrije tests voor vcc-address.js (V30: het adres van een pagina in de hash).
// Run with: node tests/js/test_vcc_address.mjs
import assert from "node:assert/strict";
import { encodeAddress, decodeAddress } from "../../custom_components/virtual_climate_controller/frontend/vcc-address.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

test("a room page round-trips through the hash", () => {
  const hash = encodeAddress({ view: "rooms", room: "woonkamer", roomBlocks: ["regelpad", "sensoren"], houseBlocks: [] });
  assert.equal(hash, "#view=rooms&room=woonkamer&rb=regelpad%2Csensoren");
  assert.deepEqual(decodeAddress(hash), { view: "rooms", room: "woonkamer", roomBlocks: ["regelpad", "sensoren"] });
});

test("the house page with its open blocks round-trips", () => {
  const hash = encodeAddress({ view: "house", room: null, roomBlocks: [], houseBlocks: ["cv", "tapwater"] });
  assert.deepEqual(decodeAddress(hash), { view: "house", houseBlocks: ["cv", "tapwater"] });
});

test("an empty address encodes to nothing and decodes to null", () => {
  assert.equal(encodeAddress({}), "");
  assert.equal(decodeAddress(""), null);
  assert.equal(decodeAddress("#"), null);
});

test("a bad view or a room key with odd characters is dropped, not trusted", () => {
  assert.deepEqual(decodeAddress("#view=evil&room=a%20b"), null);
  assert.deepEqual(decodeAddress("#view=rooms&room=../../x"), { view: "rooms" });
  assert.equal(encodeAddress({ view: "rooms", room: "a b" }), "#view=rooms");
});

test("block lists keep only plain keys", () => {
  assert.deepEqual(decodeAddress("#rb=regelpad,<script>,sensoren").roomBlocks, ["regelpad", "sensoren"]);
});

console.log(`\n${passed} passed`);
