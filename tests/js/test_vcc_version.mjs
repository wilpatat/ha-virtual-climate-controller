// The version badge: beta or release, and what the HACS update entity says.
// Run with: node tests/js/test_vcc_version.mjs
import assert from "node:assert/strict";

const { parseVersion, storePath, updateInfo } = await import("../../custom_components/virtual_climate_controller/frontend/panel/version.js");

assert.deepEqual(parseVersion("0.11.0b5"), { number: "0.11.0", pre: "beta 5" });
assert.deepEqual(parseVersion("v0.12.0"), { number: "0.12.0", pre: null });
assert.equal(parseVersion("a1b2c3d"), null);

const url = "https://github.com/someone/ha-virtual-climate-controller/releases/v0.12.0";
const states = (state, latest) => ({ "update.other": { state: "on", attributes: { release_url: "https://example.org/x" } },
  "update.vcc": { state, attributes: { release_url: url, latest_version: latest } } });
assert.deepEqual(updateInfo(states("on", "v0.12.0")), { known: true, entityId: "update.vcc", latest: { number: "0.12.0", pre: null } });
assert.equal(updateInfo(states("off", "v0.11.0b5")).latest, null);
assert.equal(updateInfo(states("unavailable", "v0.12.0")).known, false);
assert.deepEqual(updateInfo({}), { known: false, entityId: null, latest: null });
assert.match(storePath({ hacs: {} }), /^\/hacs\/_my_redirect\/hacs_repository\?owner=[^&]+&repository=ha-virtual-climate-controller&/);
assert.match(storePath({ hacs: {}, marketplace: {} }), /^\/marketplace\/_my_redirect\//);
assert.equal(storePath({ lovelace: {} }), null);
// The addresses Home Assistant's Marketplace and HACS give, and the private repository that is not this one.
const at = (release_url) => updateInfo({ "update.x": { state: "off", attributes: { release_url } } }).known;
assert.equal(at("https://github.com/someone/ha-virtual-climate-controller/releases/tag/v0.11.0b5"), true);
assert.equal(at("https://github.com/someone/ha-virtual-climate-controller"), true);
assert.equal(at("https://github.com/someone/ha-virtual-climate-controller-other/releases/tag/v1.0.0"), false);
const repo = "https://github.com/someone/ha-virtual-climate-controller/releases/tag/v0.11.0b5";
assert.equal(updateInfo({ "update.old": { state: "unavailable", attributes: { release_url: repo } },
  "update.new": { state: "off", attributes: { release_url: repo } } }).entityId, "update.new");
console.log("ok - versie in de woningkaart");
