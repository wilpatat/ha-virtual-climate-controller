// Ronde getallen langs de waarde-as van de tijdgrafieken.
// Run with: node tests/js/test_vcc_axis.mjs
import assert from "node:assert/strict";

const { niceValueStep } = await import("../../custom_components/virtual_climate_controller/frontend/panel/common.js");

assert.equal(niceValueStep(6483), 2000);
assert.equal(niceValueStep(32, 1), 10);
assert.equal(niceValueStep(3, 1), 1);
assert.equal(niceValueStep(2), 0.5);
assert.equal(niceValueStep(100, 50), 50);
console.log("ok - assen: ronde stappen");
