// What the wizard builds: a new device takes no momentary state from its template.
import assert from "node:assert";
import { buildBackup, wizardProblem } from "../../custom_components/virtual_climate_controller/frontend/vcc-wizard.js";

const template = { heater_entity: "climate.a", floor_heating: true,
  settings: { target: 21, mode: "off", fan: "high", fan_expires: "2026-12-29T10:00:00", power_control_enabled: false,
    learned_power: { watts: 1900 }, power_low: 30, power_medium: 50 } };

const copy = buildBackup(template, { source: "climate.b", isNew: true, startOn: true, target: 24, power_low: "", floorHeating: false });
assert.strictEqual(copy.settings.fan, "auto");
assert.strictEqual(copy.settings.fan_expires, undefined);
assert.strictEqual(copy.settings.power_control_enabled, true);
assert.strictEqual(copy.settings.learned_power, undefined);
assert.strictEqual(copy.settings.power_low, 40);
assert.strictEqual(copy.settings.power_medium, 50);
assert.strictEqual(copy.settings.target, 24);
assert.strictEqual(copy.settings.mode, "auto");
assert.strictEqual(copy.floor_heating, false);

const restore = buildBackup(template, { source: "climate.a", isNew: true, keepLearned: true });
assert.strictEqual(restore.settings.power_control_enabled, false);
assert.strictEqual(restore.settings.learned_power.watts, 1900);

const edit = buildBackup(template, { source: "climate.a", keepLearned: true });
assert.strictEqual(edit.settings.fan, "high");
assert.strictEqual(edit.settings.target, 21);
assert.strictEqual(edit.settings.mode, "off");
// A target outside what the device can take only blocks when you changed it.
const w = { kind: "cv_zone", target: 6, intervention: 0, sources: [] };
assert.ok(wizardProblem("regeling", w, { targetRange: [8, 25], targetKept: 18 }));
assert.strictEqual(wizardProblem("regeling", w, { targetRange: [8, 25], targetKept: 6 }), null);
console.log("ok");
