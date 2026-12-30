// Elk paneelbestand moet als module te lezen zijn: één dubbele declaratie maakt het hele paneel leeg.
// Run with: node tests/js/test_vcc_panel_syntax.mjs (geen framework, geen build).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../../custom_components/virtual_climate_controller/frontend/", import.meta.url);
const files = [root, new URL("panel/", root)].flatMap((dir) =>
  readdirSync(dir).filter((name) => name.endsWith(".js")).map((name) => new URL(name, dir)));
assert.ok(files.length > 10);
for (const file of files) {
  const source = readFileSync(file, "utf8");
  if (!/^(import|export) /m.test(source)) continue;
  try {
    execFileSync(process.execPath, ["--check", "--input-type=module"], { input: source, stdio: ["pipe", "pipe", "pipe"] });
  } catch (err) {
    assert.fail(`${file.pathname}: ${String(err.stderr).split("\n").find((l) => l.includes("Error"))}`);
  }
}
console.log(`ok - ${files.length} paneelbestanden zijn te lezen`);
