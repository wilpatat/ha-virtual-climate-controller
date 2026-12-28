// Pure tests for the per-device influence line (24-12, geen grafiek).
// Run with: node tests/js/test_vcc_per_apparaat.mjs
import assert from "node:assert/strict";
import { deviceInfluence } from "../../custom_components/virtual_climate_controller/frontend/vcc-regelpad.js";

// Voorrang kost iets: het apparaat vraagt 60 %, krijgt na voorrang 40 %.
const reduced = deviceInfluence({ requested: 60, allocated: 40, stage: "medium" }, { actual_power: "medium" });
assert.equal(reduced.requested, 60);
assert.equal(reduced.allocated, 40);
assert.equal(reduced.reduced, true);
assert.equal(reduced.stage, "medium");

// Geen voorrang: allocated gelijk aan requested, dus niet "verlaagd".
const full = deviceInfluence({ requested: 50, allocated: 50 }, { actual_power: "low" });
assert.equal(full.reduced, false);
assert.equal(full.stage, "low", "stand valt terug op de gemelde stand van het apparaat");

// Geen beslissing: alles null, nooit een verzonnen getal.
const none = deviceInfluence(undefined, {});
assert.equal(none.requested, null);
assert.equal(none.allocated, null);
assert.equal(none.reduced, false);
assert.equal(none.stage, null);

console.log("ok - per apparaat: invloed op de ruimte (aandeel, voorrang, stand)");
