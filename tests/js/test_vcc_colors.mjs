// Tests voor vcc-colors.js (bouwplan 6d): één set kleuren per betekenis, ringen en status.
import assert from "node:assert/strict";
import { COLORS, colorVar, colorVars, colorName, roomStatus, ringFraction, arcPath, ringSvg, heatColor } from "../../custom_components/virtual_climate_controller/frontend/vcc-colors.js";

// Paars is stroom; CV aanvoer rood, retour blauw; geen twee betekenissen met stroomkleur.
assert.equal(COLORS.power, "#8b5cf6");
assert.equal(Object.values(COLORS).filter((v) => v === COLORS.power).length, 1, "alleen stroom is paars");
assert.equal(colorVar("tapToday"), "var(--vcc-tap-today)");
assert.throws(() => colorVar("geel"));
assert.equal(colorName("noReading"), "no-reading");
const vars = colorVars();
assert.match(vars, /--vcc-power: var\(--vcc-color-power, #8b5cf6\);/);
for (const k of Object.keys(COLORS)) assert.ok(vars.includes(`--vcc-${colorName(k)}:`), k);

// Status: boven het doel is op doel (vorstdoel), net eronder ook, verder eronder te koud.
assert.equal(roomStatus(18, 7), "onTarget");
assert.equal(roomStatus(19.8, 20), "onTarget");
assert.equal(roomStatus(19.5, 20), "tooCold");
assert.equal(roomStatus(null, 20), "noReading");
assert.equal(roomStatus(20, 20, true), "fault");
assert.equal(roomStatus(17, null), "onTarget");

// Schaal 5-30 °C, buiten de schaal afgekapt.
assert.equal(ringFraction(5), 0);
assert.equal(ringFraction(30), 1);
assert.equal(ringFraction(17.5), 0.5);
assert.equal(ringFraction(40), 1);
assert.equal(ringFraction(undefined), null);
assert.equal(arcPath(18, 18, 10, 0), "");
assert.match(arcPath(18, 18, 10, 1), /A10 10 0 1 1/, "volle boog is een grote boog");
assert.match(arcPath(18, 18, 10, 0.5), /A10 10 0 0 1/, "135 graden is een kleine boog");

// Twee bronnen: CV buiten, stroom binnen; zonder bron één grijze ring; doel als stip.
const two = ringSvg({ size: 36, current: 18, target: 20, rings: [{ color: "supply", on: true }, { color: "power", on: false }] });
const strokes = [...two.matchAll(/stroke="(var\(--vcc-[a-z-]+\))"/g)].map((m) => m[1]);
assert.deepEqual(strokes, ["var(--vcc-supply)", "var(--vcc-power)"]);
assert.match(two, /opacity="0.45"/, "een bron die nu niet verwarmt is getint");
assert.equal((two.match(/<circle/g) || []).length, 2, "een doelstip op elke ring");
const dots = [...two.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map((m) => [Number(m[1]) - 18, Number(m[2]) - 18]);
const angle = ([x, y]) => Math.atan2(y, x);
assert.ok(Math.abs(angle(dots[0]) - angle(dots[1])) < 0.01, "beide stippen op dezelfde hoek");
assert.ok(Math.hypot(...dots[1]) < Math.hypot(...dots[0]), "de tweede stip op de binnenring");
// V27: een apparaat dat met de hand op het apparaat zelf anders staat, heeft zijn eigen stip.
const apart = ringSvg({ size: 36, current: 18, target: 20, rings: [{ color: "supply", on: true }, { color: "power", on: false, target: 17 }] });
const apartDots = [...apart.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map((m) => [Number(m[1]) - 18, Number(m[2]) - 18]);
assert.equal(apartDots.length, 2);
assert.ok(Math.abs(angle(apartDots[0]) - angle(dots[0])) < 0.01, "de CV-stip blijft op het ruimtedoel");
assert.ok(Math.abs(angle(apartDots[1]) - angle(apartDots[0])) > 0.05, "de elektrische stip staat op zijn eigen doel");
const none = ringSvg({ size: 36, current: null, target: null, rings: [] });
assert.ok(!none.includes("var(--vcc-"), "zonder meting alleen de grijze baan");
assert.equal((none.match(/<path/g) || []).length, 1);
const grey = ringSvg({ size: 36, current: 18, target: 18, rings: [] });
assert.ok(grey.includes("var(--vcc-no-reading)"));
assert.equal((grey.match(/<circle/g) || []).length, 1, "één ring, één stip");
console.log("vcc-colors: alle tests geslaagd");

// Warmtebeeld van de radiator (V39): grijs bij geen warmtevraag, rood bij 100 %, lineair ertussen.
assert.equal(heatColor(0), COLORS.heatCold);
assert.equal(heatColor(100), COLORS.heatHot);
assert.equal(heatColor(null), COLORS.heatCold, "geen vraag bekend is grijs");
assert.equal(heatColor(-20), COLORS.heatCold);
assert.equal(heatColor(150), COLORS.heatHot);
assert.equal(heatColor(50), "#b06063", "precies halverwege: per kanaal het gemiddelde");
assert.match(heatColor(33), /^#[0-9a-f]{6}$/);
