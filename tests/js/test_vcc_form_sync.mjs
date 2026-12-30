// Een hergebruikt invulveld toont de waarde van de regel die het nu is, niet wat er eerder in stond.
// Run with: node tests/js/test_vcc_form_sync.mjs
import assert from "node:assert/strict";

const { controlState, syncFormControl } = await import("../../custom_components/virtual_climate_controller/frontend/panel/common.js");

// Een nagemaakt invoerveld: attributen en de getoonde waarde staan los van elkaar, zoals in de browser.
function input(attrs, shown = attrs.value ?? "") {
  return {
    tagName: "INPUT", type: attrs.type || "number", value: shown, checked: "checked" in attrs,
    get attributes() { return Object.entries(attrs).map(([name, value]) => ({ name, value })); },
    getAttribute: (n) => attrs[n] ?? null, hasAttribute: (n) => n in attrs,
    set(n, v) { attrs[n] = v; },
  };
}

// Na opslaan sorteert de lijst opnieuw: dit veld was Bijkeuken (getypt: 5) en is nu Logeerkamer (0).
const el = input({ value: "0", "data-house-priority": "bijkeuken" }, "5");
const before = controlState(el);
el.set("data-house-priority", "logeerkamer");
syncFormControl(el, input({ value: "0", "data-house-priority": "logeerkamer" }), before, null);
assert.equal(el.value, "0", "the next room in the list shows its own priority");

// Zelfde regel, zelfde waarde: wat de gebruiker aan het typen is blijft staan.
const typing = input({ value: "0", "data-house-priority": "hal" }, "7");
syncFormControl(typing, input({ value: "0", "data-house-priority": "hal" }), controlState(typing), typing);
assert.equal(typing.value, "7");
syncFormControl(typing, input({ value: "0", "data-house-priority": "hal" }), controlState(typing), null);
assert.equal(typing.value, "7", "also without focus: an unsaved value is not wiped by a live refresh");

// Een vinkje op een hergebruikt element volgt de nieuwe regel.
const box = input({ type: "checkbox", "data-cycle": "10" });
box.checked = true;
const was = controlState(box);
box.set("data-cycle", "40");
syncFormControl(box, input({ type: "checkbox", "data-cycle": "40" }), was, null);
assert.equal(box.checked, false);
console.log("ok - hergebruikte invulvelden tonen de juiste waarde");
