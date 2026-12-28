// Pure, DOM-vrije rekenkern van het Vermogen-blok op de Huis-pagina: hoe het huismaximum over
// de elektrische kachels verdeeld is, en wat er vrij is. De renderer (panel/house.js) leest
// alleen wat deze functie teruggeeft; geen rekenwerk in de weergave.
//
// Invoer: maxWatts (het huismaximum, of null/0 = geen maximum), heaters: [{ name, room, stand,
// nowWatts, allowanceWatts, limit }] in volgorde van prioriteit (bovenaan = hoogste prioriteit).
// nowWatts is een schatting uit het vermogen op Hoog en de stand, geen meting per kachel.

export function powerBalance({ maxWatts, heaters }) {
  const max = Number(maxWatts) > 0 ? Number(maxWatts) : null;
  const rows = (heaters || []).map((h) => ({
    ...h,
    nowWatts: Math.max(0, Number(h.nowWatts) || 0),
  }));
  const used = rows.reduce((sum, r) => sum + r.nowWatts, 0);
  if (max === null) {
    return { max: null, used, free: null, over: false, segments: [], rows };
  }
  // De balk loopt tot het grootste van maximum en gebruik, zodat hij ook bij overschrijding klopt.
  const scale = Math.max(max, used);
  const free = Math.max(0, max - used);
  const segments = rows
    .filter((r) => r.nowWatts > 0)
    .map((r) => ({ kind: "heater", name: r.name, watts: r.nowWatts, pct: (r.nowWatts / scale) * 100 }));
  if (free > 0) segments.push({ kind: "free", watts: free, pct: (free / scale) * 100 });
  return { max, used, free, over: used > max, segments, rows };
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
