// Keuze 1 (2026-12-26): de startmodus van een nieuw apparaat komt uit de wizard, niet uit een stille default.
// Run with: node tests/js/test_vcc_startmodus.mjs. All entity ids here are made up.
import assert from "node:assert/strict";
import { buildBackup } from "../../custom_components/virtual_climate_controller/frontend/vcc-wizard.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const template = { heater_entity: "climate.demo_heater", settings: { mode: "off", target: 20 } };

test("startOn true: a new device starts on (auto)", () => {
  const b = buildBackup(template, { source: "climate.demo_heater", startOn: true });
  assert.equal(b.settings.mode, "auto");
});

test("startOn false: the device stays off until the owner turns it on", () => {
  const b = buildBackup({ ...template, settings: { mode: "auto", target: 20 } }, { source: "climate.demo_heater", startOn: false });
  assert.equal(b.settings.mode, "off");
});

test("no startOn (a change of an existing device): the template's mode is kept", () => {
  const b = buildBackup({ ...template, settings: { mode: "auto", target: 20 } }, { source: "climate.demo_heater" });
  assert.equal(b.settings.mode, "auto");
});

console.log(`${passed} passed`);
