// A room shows the measured outdoor temperature and, with wind, the one VCC calculates with.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../../custom_components/virtual_climate_controller/frontend/panel/network.js", import.meta.url), "utf8");
const body = src.match(/  _outdoorRows\(states\) \{[\s\S]*?\n  \},/)[0];
const fmt = (v, d, u) => `${Number(v).toFixed(d).replace(".", ",")}${u}`;
const panel = new Function("fmt", `return ({ _outdoorShort: () => "9,0°", ${body} });`)(fmt);
const state = (measured, used) => ({ measurement: { outdoor_temperature: measured }, decision: { outdoor: used } });

assert.deepEqual(panel._outdoorRows([state(8.3, 7.595)]), { raw: "8,3°", used: "7,6°" });
assert.deepEqual(panel._outdoorRows([state(8.3, 8.3)]), { raw: "8,3°", used: null }, "no wind: one number");
assert.deepEqual(panel._outdoorRows([undefined, { error: "x" }]), { raw: "9,0°", used: null }, "not loaded: the house value");
console.log("ok - wind: een ruimte toont gemeten en gerekend");
