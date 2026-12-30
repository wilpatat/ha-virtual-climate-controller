// The learned graph draws what VCC calculates with (core/learn.py, Learner.base_power).
// The same numbers are asserted in tests/test_core_learn.py.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../../custom_components/virtual_climate_controller/frontend/panel/common.js", import.meta.url), "utf8");
const body = src.match(/export function lossFactorUsed\([\s\S]*?\n\}/)[0].replace("export ", "");
const lossFactorUsed = new Function(`${body}; return lossFactorUsed;`)();
const bands = [{ b: 6, w: 6, q: 5.8 }, { b: 8, w: 0.3, q: 8.2 }, { b: 10, w: 30, q: 2 }];
const q = (t) => Number(lossFactorUsed(bands, t).toFixed(3));

assert.equal(q(7.9), 5.662, "its own band");
assert.equal(q(8.1), 2.697, "too few periods: all bands together");
assert.equal(q(-4), 2.697, "nothing learned there: all bands together");
assert.equal(q(10), 2.033, "the next step starts at the band edge");
assert.equal(lossFactorUsed([], 5), 4, "nothing learned: the start value");
console.log("ok - leergrafiek: zelfde verliesgetal als de regeling");
