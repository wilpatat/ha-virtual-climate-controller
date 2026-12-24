// Alle kleuren van het VCC-paneel op één plek, per betekenis (bouwplan stap 6d, afgesproken
// met de eigenaar op 23-12: "Paars is de stroomkleur, leg dat vast dan hanteren we dat
// overal"). Het paneel zet ze als CSS-variabelen op :host (colorVars), zodat elk onderdeel -
// ringen, iconen, badges, leidingen, grafieklijnen - dezelfde kleur gebruikt via
// var(--vcc-<naam>) en nergens een losse kleurcode staat. Een thema kan elke kleur
// overschrijven met --vcc-color-<naam> (dat kon al voor room, eurom en target).
// Puur en zonder DOM: getest in tests/js/test_vcc_colors.mjs.

export const COLORS = Object.freeze({
  supply: "#d32f2f", // CV: aanvoer, vlam, CV-ring in de ruimtelijst
  return: "#1976d2", // CV: retour
  power: "#8b5cf6", // stroom en elektrische verwarming: leiding, icoon, ring, grafiek, badge
  gas: "#e0a800", // gas
  tap: "#4fc3f7", // tapwater: debiet
  tapToday: "#0288d1", // tapwater: liters vandaag
  outdoor: "#78909c", // buitentemperatuur
  room: "#e0893f", // kamertemperatuur in grafieken
  target: "#4d96d9", // doel
  forecast: "#26a69a", // verwachting (was paars; paars is nu alleen stroom)
  without: "#888888", // verwachting zonder ingreep
  requested: "#c9803e", // gevraagd vermogen
  delivered: "#4caf50", // geleverde stand
  mod: "#ef6c00", // ketelmodulatie
  onTarget: "#4caf50", // status: op doel
  tooCold: "#4d96d9", // status: te koud
  fault: "#db4437", // status: storing / apparaat onbereikbaar
  noReading: "#9e9e9e", // status: geen meting
  attention: "#e0a800", // aandacht: uit, bevroren (knoppen), geen fout
  heatCold: "#8d9096", // warmtebeeld radiator: geen warmtevraag (grijs)
  heatHot: "#d32f2f", // warmtebeeld radiator: 100 % warmtevraag (rood)
  valve: "#f4f0e8", // radiatorkraan: de kop
  valveRim: "#8a8378", // radiatorkraan: rand en steel
  valveOn: "#fde3cf", // radiatorkraan: kop als er warmte gevraagd wordt
  valveOff: "#ece7dc", // radiatorkraan: kop zonder warmtevraag
  valveText: "#55504a", // radiatorkraan: het doel op de kop
});

export const colorName = (key) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

// var(--vcc-<naam>) voor gebruik in CSS en in SVG-attributen.
export const colorVar = (key) => {
  if (!(key in COLORS)) throw new Error(`Onbekende kleur: ${key}`);
  return `var(--vcc-${colorName(key)})`;
};

// De declaraties voor :host, elk met een thema-overschrijving ervoor.
export function colorVars() {
  return Object.entries(COLORS).map(([k, v]) => `--vcc-${colorName(k)}: var(--vcc-color-${colorName(k)}, ${v});`).join(" ");
}

// Het warmtebeeld van een radiator (V39): van heatCold bij 0 % warmtevraag naar heatHot bij
// 100 %, lineair per kanaal. Buiten 0-100 wordt afgekapt; een ontbrekende waarde is 0 %.
const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const rgbToHex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
export function heatColor(pct) {
  const f = Math.max(0, Math.min(100, Number(pct) || 0)) / 100;
  const cold = hexToRgb(COLORS.heatCold);
  const hot = hexToRgb(COLORS.heatHot);
  return rgbToHex(cold.map((v, i) => Math.round(v + (hot[i] - v) * f)));
}

// Status van een ruimte voor de gekleurde stip in de ruimtelijst. Boven het doel telt als op
// doel: een ruimte op vorstdoel die warmer is, is geen probleem.
export function roomStatus(current, target, anyUnavailable = false) {
  if (anyUnavailable) return "fault";
  if (current === null || current === undefined || !Number.isFinite(Number(current))) return "noReading";
  if (target !== null && target !== undefined && Number.isFinite(Number(target)) && Number(current) < Number(target) - 0.3) return "tooCold";
  return "onTarget";
}

// De ringen rond de temperatuur (bouwplan 6d): een boog van 270 graden over 5-30 °C, met een
// stip op het doel. Verwarmt een ruimte met CV én elektrisch, dan twee ringen: CV als
// buitenring, elektrisch als binnenring. Met één bron één ring in die kleur, zonder bron een
// grijze. Een bron die nu niet verwarmt, staat getint (lagere dekking).
export const RING_MIN = 5;
export const RING_MAX = 30;
const START = 135;
const SWEEP = 270;

export function ringFraction(temp) {
  if (temp === null || temp === undefined || !Number.isFinite(Number(temp))) return null;
  return Math.max(0, Math.min(1, (Number(temp) - RING_MIN) / (RING_MAX - RING_MIN)));
}

const polar = (cx, cy, r, deg) => {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
};
const n2 = (x) => Math.round(x * 100) / 100;

export function arcPath(cx, cy, r, fraction) {
  const f = Math.max(0, Math.min(1, fraction));
  if (f <= 0) return "";
  const [x0, y0] = polar(cx, cy, r, START);
  const [x1, y1] = polar(cx, cy, r, START + SWEEP * f);
  return `M${n2(x0)} ${n2(y0)}A${n2(r)} ${n2(r)} 0 ${SWEEP * f > 180 ? 1 : 0} 1 ${n2(x1)} ${n2(y1)}`;
}

// rings: [{color: "supply"|"power"|"noReading", on: bool}], buitenste eerst.
export function ringSvg({ size, current, target, rings }) {
  const list = rings && rings.length ? rings : [{ color: "noReading", on: false }];
  const w = Math.max(2.5, size * 0.085);
  const gap = w * 0.45;
  const c = size / 2;
  const f = ringFraction(current);
  let out = "";
  list.forEach((ring, i) => {
    const r = c - w / 2 - 0.5 - i * (w + gap);
    out += `<path d="${arcPath(c, c, r, 1)}" fill="none" stroke="var(--divider-color, #555)" stroke-width="${n2(w)}" stroke-linecap="round" opacity="0.55"/>`;
    if (f !== null && f > 0) out += `<path d="${arcPath(c, c, r, f)}" fill="none" stroke="${colorVar(ring.color)}" stroke-width="${n2(w)}" stroke-linecap="round" opacity="${ring.on ? 1 : 0.45}"/>`;
  });
  // The target as a dot on every ring: the inner (electric) ring has its own dot too, not
  // only the outer one (owner, 2026-12-23). A ring whose device was set by hand on the
  // device itself (bouwplan V27) puts its dot at that device's own target.
  list.forEach((ring, i) => {
    const ft = ringFraction(ring.target ?? target);
    if (ft !== null) {
      const [tx, ty] = polar(c, c, c - w / 2 - 0.5 - i * (w + gap), START + SWEEP * ft);
      out += `<circle cx="${n2(tx)}" cy="${n2(ty)}" r="${n2(w * 0.7)}" fill="var(--primary-text-color, #fff)" stroke="var(--card-background-color, #1b1b1b)" stroke-width="1.2"/>`;
    }
  });
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">${out}</svg>`;
}
