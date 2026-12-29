// Pure tests for the radiators without a valve (V37, 24-12).
// Run with: node tests/js/test_vcc_radiator_zonder_kraan.mjs
import assert from "node:assert/strict";
import { noValveRadiators } from "../../custom_components/virtual_climate_controller/frontend/vcc-regelpad.js";

assert.deepEqual(noValveRadiators({ settings: { radiators_no_valve: ["Erker", "Hal radiator"] } }), ["Erker", "Hal radiator"]);
assert.deepEqual(noValveRadiators({ settings: {} }), []);
assert.deepEqual(noValveRadiators({ settings: { radiators_no_valve: "Erker" } }), [], "a string is not a list");
assert.deepEqual(noValveRadiators({ settings: { radiators_no_valve: ["", "Erker", 3] } }), ["Erker"]);
assert.deepEqual(noValveRadiators(undefined), []);
assert.deepEqual(noValveRadiators(null), []);
assert.deepEqual(noValveRadiators({ key: "hal", settings: { radiators_no_valve: ["Erker"] } }, { hal: ["Hal radiator", "Erker"] }), ["Erker", "Hal radiator"], "own and house list, no duplicates");
assert.deepEqual(noValveRadiators(undefined, { hal: ["Hal radiator"] }, "hal"), ["Hal radiator"], "an HA room without a VCC device");
assert.deepEqual(noValveRadiators(undefined, { hal: ["Hal radiator"] }), [], "without a key nothing is shared");
// De knoppen in de wizard moeten ook echt een klik-afhandeling hebben.
const { readFileSync } = await import("node:fs");
const read = (file) => readFileSync(new URL(`../../custom_components/virtual_climate_controller/frontend/${file}`, import.meta.url), "utf8");
// Omzetten gaat alleen via de wizard (eigenaar, V16): geen losse knop op de radiatorkaart.
assert.ok(!read("panel/rooms.js").includes("data-radiator-convert"), "de radiatorkaart heeft weer een Omzetten-knop");
for (const [file, attribute, handler] of [["panel/wizard.js", "data-radiator-link", "_linkRadiator"]]) {
  assert.ok(read(file).includes(`${attribute}="`), `${file} toont geen ${attribute}`);
  assert.ok(read("vcc-panel-dev.js").includes(`[${attribute}]`) && read("vcc-panel-dev.js").includes(handler), `${attribute} heeft geen afhandeling`);
}
// Een ruimte met alleen radiatoren zonder kraan hoort in het CV-netwerk, en maakt een huis een CV-huis
// (eigenaar, 2026-12-28).
const { cvRooms, houseHeatKinds } = await import("../../custom_components/virtual_climate_controller/frontend/vcc-house-charts.js");
const list = [{ key: "hal", devices: [] }, { key: "schuur", devices: [] }, { key: "bad", devices: [{ backend_kind: "stage" }] }];
assert.deepEqual(cvRooms(list, { hal: ["Hal radiator"] }).map((r) => r.key), ["hal"]);
assert.deepEqual(cvRooms(list), []);
assert.equal(houseHeatKinds({ radiators_no_valve: { hal: ["Hal radiator"] } }, list).cv, true);
assert.equal(houseHeatKinds({}, list).cv, false);
assert.equal(houseHeatKinds({}, [{ key: "bad", devices: [{ backend_kind: "electric_setpoint" }] }]).electric, true);
// Op de ruimtepagina staan CV en elektrisch elk in een eigen groep, en na het toevoegen ga je naar de ruimte.
assert.ok(read("panel/rooms.js").includes('group("cv"') && read("panel/rooms.js").includes('group("electric"'));
assert.ok(read("panel/wizard.js").includes("r.key === w.done.areaId"), "Naar de ruimte vindt een radiator zonder kraan niet");
assert.ok(read("panel/rooms.js").includes("data-radiator-sensor=") && read("vcc-panel-dev.js").includes("[data-radiator-sensor]"));
console.log("ok - radiators zonder kraan: alleen opgeslagen namen");
