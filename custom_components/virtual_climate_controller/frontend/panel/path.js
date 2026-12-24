// Regelpad-historie: wisselingen samenvoegen tot blokken. Een log met één record per minuut vult het
// scherm; opeenvolgende records van één apparaat met dezelfde stand, notitie en status worden één regel
// met een begin- en eindtijd. Pure functies zonder DOM, zodat ze los getest kunnen worden
// (tests/js/test_vcc_path.mjs).

// De tijdvensters die de eigenaar kan kiezen, in uren. Het eerste is de standaard.
export const PATH_WINDOWS_HOURS = [1, 2, 6, 12];

// Sleutel van een record: wat het apparaat deed. Twee records met dezelfde sleutel na elkaar horen bij
// hetzelfde blok.
export function pathKey(rec) {
  const st = rec.state || {};
  return [st.pending ?? st.commanded ?? "", rec.note ?? "", st.status ?? ""].join("|");
}

// Records van één apparaat, vanaf sinceMs, samengevoegd tot segmenten (oud naar nieuw). Een segment
// houdt de begin- en eindtijd (ms), het aantal records en één voorbeeldrecord voor de tekst.
export function bundlePath(records, heater, sinceMs) {
  const timed = (records || [])
    .map((rec) => ({ rec, ms: Date.parse(rec.time) }))
    .filter(({ ms }) => !Number.isNaN(ms) && ms >= sinceMs)
    .sort((a, b) => a.ms - b.ms);
  const out = [];
  let cur = null;
  for (const { rec, ms } of timed) {
    const key = pathKey(rec);
    if (cur && cur.key === key) {
      cur.end = ms;
      cur.count += 1;
    } else {
      if (cur) out.push(cur);
      cur = { key, heater, start: ms, end: ms, count: 1, rec };
    }
  }
  if (cur) out.push(cur);
  return out;
}

// Segmenten van alle apparaten van één ruimte, nieuwste eerst. recordsByHeater: [{ heater, records }].
export function bundleRoomPath(recordsByHeater, sinceMs) {
  return recordsByHeater
    .flatMap(({ heater, records }) => bundlePath(records, heater, sinceMs))
    .sort((a, b) => b.end - a.end);
}
