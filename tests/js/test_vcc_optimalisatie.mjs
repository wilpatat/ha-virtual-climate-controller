// Pure tests for the Optimalisatie-kaart helpers (V31, variant A, 24-12).
// Run with: node tests/js/test_vcc_optimalisatie.mjs
import assert from "node:assert/strict";
import { lossDotRadius, fewPeriods, FEW_PERIODS } from "../../custom_components/virtual_climate_controller/frontend/vcc-regelpad.js";

assert.equal(lossDotRadius(1), 5);
assert.equal(lossDotRadius(4), 7);
assert.equal(lossDotRadius(16), 11);
assert.equal(lossDotRadius(400), 11, "radius is capped");
assert.ok(lossDotRadius(9) > lossDotRadius(4), "more periods, bigger dot");
assert.equal(lossDotRadius(0), 3);
assert.equal(lossDotRadius(NaN), 3);
assert.equal(fewPeriods(2), true);
assert.equal(fewPeriods(FEW_PERIODS), false);
assert.equal(fewPeriods(12), false);
console.log("ok - Optimalisatie-kaart: stipgrootte en weinig-periodes-markering");
