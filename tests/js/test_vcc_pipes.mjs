// Pure, DOM-free tests for buildRiserSegments (custom_components/.../frontend/vcc-pipes.js).
// Run with: node tests/js/test_vcc_pipes.mjs (no framework, no build step, no npm install --
// see docs/LOCAL_HA.md and CLAUDE.md for why this repo avoids a JS toolchain for now).
import assert from "node:assert/strict";
import { buildRiserSegments } from "../../custom_components/virtual_climate_controller/frontend/vcc-pipes.js";

const OPTS = { headerHeight: 40, connectorHeight: 22 };

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

function floor(open, lastBranchY = 90, bodyHeight = 180) {
  return { open, lastBranchY, bodyHeight };
}

function noSegmentPastLast(segments, sections) {
  const lastIndex = sections.length - 1;
  const pastLast = segments.find((s) => s.section === lastIndex && s.part === "connector");
  assert.equal(pastLast, undefined, "the last section must not get a connector segment");
}

test("1 verdieping zonder 'Geen verdieping'", () => {
  const sections = [floor(true)];
  const segments = buildRiserSegments(sections, OPTS);
  assert.deepEqual(segments, [
    { section: 0, part: "header", height: 40 },
    { section: 0, part: "body", height: 90 }, // laatste sectie: stopt bij lastBranchY, niet bodyHeight
  ]);
  noSegmentPastLast(segments, sections);
});

test("2 verdiepingen zonder 'Geen verdieping'", () => {
  const sections = [floor(true), floor(true)];
  const segments = buildRiserSegments(sections, OPTS);
  assert.deepEqual(segments, [
    { section: 0, part: "header", height: 40 },
    { section: 0, part: "body", height: 180 }, // niet de laatste: volle bodyHeight, geen gat
    { section: 0, part: "connector", height: 22 },
    { section: 1, part: "header", height: 40 },
    { section: 1, part: "body", height: 90 }, // laatste: stopt bij lastBranchY
  ]);
  noSegmentPastLast(segments, sections);
});

test("3 verdiepingen zonder 'Geen verdieping'", () => {
  const sections = [floor(true), floor(true), floor(true)];
  const segments = buildRiserSegments(sections, OPTS);
  assert.deepEqual(
    segments.map((s) => s.part),
    ["header", "body", "connector", "header", "body", "connector", "header", "body"],
  );
  // Alleen de laatste sectie (index 2) stopt bij lastBranchY; de rest loopt volledig door.
  assert.equal(segments.find((s) => s.section === 0 && s.part === "body").height, 180);
  assert.equal(segments.find((s) => s.section === 1 && s.part === "body").height, 180);
  assert.equal(segments.find((s) => s.section === 2 && s.part === "body").height, 90);
  noSegmentPastLast(segments, sections);
});

test("2 verdiepingen + 'Geen verdieping' als laatste", () => {
  const sections = [floor(true), floor(true), floor(true, 50, 70)];
  const segments = buildRiserSegments(sections, OPTS);
  const last = segments.filter((s) => s.section === 2);
  assert.deepEqual(last, [
    { section: 2, part: "header", height: 40 },
    { section: 2, part: "body", height: 50 }, // de restgroep is hier de laatste sectie
  ]);
  noSegmentPastLast(segments, sections);
});

test("elk van bovenstaande met de EERSTE sectie ingeklapt: verbinding blijft, geen segment voorbij de laatste", () => {
  for (const sections of [
    [floor(false), floor(true)],
    [floor(false), floor(true), floor(true)],
    [floor(false), floor(true), floor(true, 50, 70)],
  ]) {
    const segments = buildRiserSegments(sections, OPTS);
    // De ingeklapte eerste sectie krijgt geen 'body'-segment, maar wél een header én een
    // connector naar de volgende sectie -- dat is precies wat de lijn ononderbroken houdt.
    assert.equal(segments.find((s) => s.section === 0 && s.part === "body"), undefined);
    assert.ok(segments.find((s) => s.section === 0 && s.part === "header"));
    assert.ok(segments.find((s) => s.section === 0 && s.part === "connector"));
    noSegmentPastLast(segments, sections);
  }
});

test("de laatste sectie zelf ingeklapt krijgt geen body en geen connector", () => {
  const sections = [floor(true), floor(false)];
  const segments = buildRiserSegments(sections, OPTS);
  assert.equal(segments.find((s) => s.section === 1 && s.part === "body"), undefined);
  noSegmentPastLast(segments, sections);
});

console.log(`\n${passed} tests passed`);
