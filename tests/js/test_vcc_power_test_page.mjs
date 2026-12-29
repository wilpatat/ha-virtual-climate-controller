// Vermogentest-pagina: ronde assen en de vertaling van de toelichting.
// Run with: node tests/js/test_vcc_power_test_page.mjs
import assert from "node:assert/strict";

globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => undefined, define: () => {} };
const { clampView, niceStep, noteText, panView, standOrderProblems, takeValue, wattScale, whyReliability, zoomView } = await import("../../custom_components/virtual_climate_controller/frontend/vcc-power-test.js");

assert.deepEqual(wattScale([230, 1159]), { lo: 200, hi: 1200, step: 200 });
assert.deepEqual(wattScale([500, 510]), { lo: 440, hi: 560, step: 20 }, "a flat line still gets a visible range");
assert.equal(niceStep(315, 9, [10, 15, 30, 60]), 60);
assert.equal(noteText("De cycli liggen dicht bij elkaar."), "De cycli liggen dicht bij elkaar.");
assert.equal(noteText("De cycli liggen dicht bij elkaar. 2 cyclussen weggelaten: die vielen buiten het verwachte venster."),
  "De cycli liggen dicht bij elkaar. Weggelaten cycli: 2. die vielen buiten het verwachte venster.");
assert.deepEqual(clampView(null, 200), [0, 200]);
assert.deepEqual(clampView([190, 250], 200), [140, 200], "the window stays inside the measurement");
assert.deepEqual(zoomView(null, 200, 0.5), [50, 150]);
assert.equal(zoomView([50, 150], 200, 2), null, "zooming out to everything is no view at all");
assert.deepEqual(panView([50, 150], 200, 0.5), [100, 200]);
assert.deepEqual(standOrderProblems([{ stand: "low", watts: 800 }, { stand: "medium", watts: 1200 }, { stand: "high", watts: 2000 }]), []);
assert.deepEqual(standOrderProblems([{ stand: "high", watts: 1210 }, { stand: "medium", watts: 1200 }]), [["high", "medium"]]);
assert.match(whyReliability({ watts: 1000, cycles: 2, spread_pct: 3.4, flat_pct: 96, reliability: "midden" }),
  /Betrouwbaarheid midden: 2 cycli tellen mee, onderling 3% verschil, tijdens Aan 96% van de tijd vlak\./);
assert.equal(whyReliability({ watts: null, cycles: 0 }), "");
assert.deepEqual(takeValue("stage", "low", 820, 2000), ["power_low", 41]);
assert.deepEqual(takeValue("stage", "high", 1980.4, 2000), ["power_high_watts", 1980]);
assert.deepEqual(takeValue("electric", null, 1500, 0), ["power_high_watts", 1500]);
assert.equal(takeValue("stage", "medium", 1200, 0), null, "a percentage needs a High power");
assert.equal(takeValue("stage", "low", Number("abc"), 2000), null);
console.log("ok - vermogentest: assen, toelichting, zoomen, standcontrole en overnemen");
