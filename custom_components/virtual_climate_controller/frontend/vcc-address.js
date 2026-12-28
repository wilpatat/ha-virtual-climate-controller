// Adres van een pagina in het VCC-paneel (V30, bouwplan 2026-12-23, de eigenaar: "a, ja"):
// de plek staat in de hash, zodat F5, een herstart van HA en de terugknop je terugbrengen
// waar je was. Pure en DOM-vrij; zie tests/js/test_vcc_address.mjs.
//   #view=house|rooms&room=<ruimte>&rb=<blokken van de ruimte>&hb=<blokken van Huis>
const VIEWS = ["house", "rooms"];
const KEY = /^[a-z0-9_-]+$/i;

const keys = (list) => (Array.isArray(list) ? list.filter((k) => typeof k === "string" && KEY.test(k)) : []);

export function encodeAddress({ view, room, roomBlocks, houseBlocks } = {}) {
  const p = new URLSearchParams();
  if (VIEWS.includes(view)) p.set("view", view);
  if (typeof room === "string" && KEY.test(room)) p.set("room", room);
  const rb = keys(roomBlocks);
  if (rb.length) p.set("rb", rb.join(","));
  const hb = keys(houseBlocks);
  if (hb.length) p.set("hb", hb.join(","));
  const s = p.toString();
  return s ? `#${s}` : "";
}

// Geeft null als de hash geen (geldig) adres bevat; anders alleen de onderdelen die er zijn.
export function decodeAddress(hash) {
  const s = String(hash || "").replace(/^#/, "");
  if (!s) return null;
  const p = new URLSearchParams(s);
  const out = {};
  const view = p.get("view");
  if (VIEWS.includes(view)) out.view = view;
  const room = p.get("room");
  if (room && KEY.test(room)) out.room = room;
  if (p.has("rb")) out.roomBlocks = p.get("rb").split(",").filter((k) => KEY.test(k));
  if (p.has("hb")) out.houseBlocks = p.get("hb").split(",").filter((k) => KEY.test(k));
  return Object.keys(out).length ? out : null;
}
