// Na een update laadt Home Assistant de nieuwe paneelbestanden in dezelfde pagina: elk element
// mag dan niet nog eens worden aangemeld.
// Run with: node tests/js/test_vcc_define_once.mjs
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const base = new URL("../../custom_components/virtual_climate_controller/frontend/", import.meta.url);
const files = [...readdirSync(base), ...readdirSync(new URL("panel/", base)).map((f) => `panel/${f}`)].filter((f) => f.endsWith(".js") && f !== "vcc-panel.js");
let found = 0;
for (const file of files) {
  for (const line of readFileSync(new URL(file, base), "utf8").split("\n")) {
    const m = line.match(/customElements\.define\("([\w-]+)"/);
    if (!m) continue;
    found++;
    assert.ok(line.includes(`customElements.get("${m[1]}")`), `${file}: ${m[1]} wordt zonder controle aangemeld`);
  }
}
assert.ok(found >= 2);
console.log("ok - elementen worden een keer aangemeld");
