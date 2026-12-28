// Tests voor de CSS-klassen van de iconen in vcc-icons.js (V20, 2026-12-28): elke tekening heeft klassen,
// zodat de stylesheet ze kan aanspreken. De tekening zelf (attributen, maten) blijft ongewijzigd.
import assert from "node:assert/strict";
import { tile, radiatorGlyph, electricGlyph, floorGlyph, euromSymbol } from "../../custom_components/virtual_climate_controller/frontend/vcc-icons.js";

// Het kader en de tekening krijgen klassen.
const t = tile("<g></g>", { size: 56 });
assert.match(t, /^<svg class="vcc-icon" width="56"/);
assert.match(t, /<rect class="vcc-icon-tile" x="2" y="2"/);
assert.match(t, /fill="#3b4048"/, "de kaartkleur staat nog als attribuut (dezelfde waarde als in de CSS)");

// Radiator: frame, strepen, kraankop, kraanlabel en het mechanische kraantje.
const r = radiatorGlyph({ color: "#f00", valve: true, label: "21°" });
for (const c of ["vcc-icon-frame vcc-icon-radiator", "vcc-icon-fin", "vcc-icon-valve", "vcc-icon-valve-head", "vcc-icon-label"]) {
  assert.ok(r.includes(`class="${c}"`), c);
}
assert.ok(radiatorGlyph({ valve: "mechanical" }).includes('class="vcc-icon-valve-mech"'));
assert.ok(!radiatorGlyph({ valve: false }).includes("vcc-icon-valve"), "zonder kraan geen kraanklassen");

// Elektrisch, vloer en Eurom.
assert.ok(electricGlyph("low").includes('class="vcc-icon-frame vcc-icon-electric"'));
assert.equal((floorGlyph().match(/class="vcc-icon-ray"/g) || []).length, 3, "drie stralen");
assert.ok(floorGlyph().includes('class="vcc-icon-floor"'));
assert.ok(euromSymbol().includes('class="vcc-icon-eurom"'));
assert.ok(euromSymbol().includes('class="vcc-icon-eurom-steam"'));
