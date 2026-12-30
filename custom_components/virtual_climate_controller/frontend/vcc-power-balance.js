// Pure, DOM-vrije rekenkern van het Vermogen-blok op de Huis-pagina: hoe het huismaximum over
// de elektrische kachels verdeeld is, en wat er vrij is. De renderer (panel/house.js) leest
// alleen wat deze functie teruggeeft; geen rekenwerk in de weergave.
//
// Invoer: maxWatts (het huismaximum, of null/0 = geen maximum), heaters: [{ name, room, stand,
// nowWatts, allowanceWatts, limit }] in volgorde van prioriteit (bovenaan = hoogste prioriteit).
// nowWatts is een schatting uit het vermogen op Hoog en de stand, geen meting per kachel.

// otherWatts: wat de rest van het huis gebruikt (P1 min kachels), 0 zonder P1-meter. used is alleen de
// kachels, total is het hele huis zoals VCC ermee rekent.
// heldWatts: wat VCC na een piek van de laatste minuten nog niet weggeeft; het wordt niet verbruikt,
// maar is ook niet vrij.
export function powerBalance({ maxWatts, heaters, otherWatts, heldWatts }) {
  const other = Math.max(0, Number(otherWatts) || 0);
  const held = Math.max(0, Number(heldWatts) || 0);
  const max = Number(maxWatts) > 0 ? Number(maxWatts) : null;
  const rows = (heaters || []).map((h) => ({
    ...h,
    nowWatts: Math.max(0, Number(h.nowWatts) || 0),
  }));
  const used = rows.reduce((sum, r) => sum + r.nowWatts, 0);
  const total = used + other + held;
  if (max === null) {
    return { max: null, used, other, held, total, free: null, over: false, segments: [], rows };
  }
  // De balk loopt tot het grootste van maximum en gebruik, zodat hij ook bij overschrijding klopt.
  const scale = Math.max(max, total);
  const free = Math.max(0, max - total);
  const segments = rows
    .filter((r) => r.nowWatts > 0)
    .map((r) => ({ kind: "heater", name: r.name, watts: r.nowWatts, pct: (r.nowWatts / scale) * 100 }));
  if (other > 0) segments.push({ kind: "other", watts: other, pct: (other / scale) * 100 });
  if (held > 0) segments.push({ kind: "held", watts: held, pct: (held / scale) * 100 });
  if (free > 0) segments.push({ kind: "free", watts: free, pct: (free / scale) * 100 });
  return { max, used, other, held, total, free, over: total > max, segments, rows };
}

// Eén kachel in de lijst: waar zijn nu-vermogen en zijn "mag nu max" staan op de eigen schaal
// (het vermogen op Hoog, 0-100 %). allowPct is null als er geen toekenning is.
export function heaterTrack({ nowWatts, allowanceWatts, highWatts }) {
  const high = Number(highWatts) > 0 ? Number(highWatts) : null;
  if (high === null) return { nowPct: 0, allowPct: null };
  const clamp = (v) => Math.min(100, Math.max(0, v));
  const now = Math.max(0, Number(nowWatts) || 0);
  const allow = allowanceWatts == null ? null : Number(allowanceWatts);
  return {
    nowPct: clamp((now / high) * 100),
    allowPct: allow === null || !Number.isFinite(allow) ? null : clamp((allow / high) * 100),
  };
}

// Wat nog niet is ingesteld, zodat de grens niet of niet volledig werkt. Een leeg of 0 maximum
// betekent "geen grens": VCC bewaakt dat deel dan niet. Geeft een lijst met meldingen terug.
// houseMaxWatts: het huismaximum (0/null = niet ingesteld); heaters: [{ name, room, highWatts }];
// roomMaxByRoom: { ruimtenaam: W } (0/null = niet ingesteld).
export function setupGaps({ houseMaxWatts, heaters, roomMaxByRoom }) {
  const gaps = [];
  if (!(Number(houseMaxWatts) > 0)) gaps.push({ kind: "house" });
  const rooms = new Set();
  for (const h of heaters || []) {
    if (!(Number(h.highWatts) > 0)) gaps.push({ kind: "high", name: h.name });
    rooms.add(h.room);
  }
  for (const room of rooms) {
    if (!(Number(roomMaxByRoom?.[room]) > 0)) gaps.push({ kind: "room", room });
  }
  return gaps;
}

// Kleur van stukje i van n in een vermogensbalk: van licht naar donker. Gemengd met wit en zwart (niet met
// doorzichtig), anders draait de richting om tussen een licht en een donker thema.
export function barShade(i, n) {
  const at = n > 1 ? Math.min(1, Math.max(0, i / (n - 1))) : 0.5;
  return at < 0.5
    ? `color-mix(in srgb, var(--vcc-power) ${Math.round(45 + at * 110)}%, #fff)`
    : `color-mix(in srgb, var(--vcc-power) ${Math.round(100 - (at - 0.5) * 100)}%, #000)`;
}
