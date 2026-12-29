import test from "node:test";
import assert from "node:assert/strict";
import { matchChildren, nodeKey } from "../../custom_components/virtual_climate_controller/frontend/vcc-morph.js";

test("an inserted element does not shift the others", () => {
  assert.deepEqual(matchChildren(["a", "other", "free"], ["a", "b", "other", "free"]), [0, -1, 1, 2]);
});

test("a removed element does not shift the others, and equal keys keep their order", () => {
  assert.deepEqual(matchChildren(["p", "div", "div", "mark"], ["div", "div", "mark"]), [1, 2, 3]);
});

test("the key is the kind, the first class and the own id", () => {
  const el = (attrs) => ({ nodeType: 1, tagName: "DIV", getAttribute: (a) => attrs[a] ?? null });
  assert.equal(nodeKey(el({ class: "phase-row over", "data-key": "L1" })), "DIV|phase-row|L1");
  assert.equal(nodeKey(el({})), "DIV||");
  assert.equal(nodeKey({ nodeType: 3 }), "#3");
});
