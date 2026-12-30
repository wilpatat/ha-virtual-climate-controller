// Gedeelde iconbibliotheek van het paneel. Eén plek waar de tekeningen van de apparaten staan;
// de weergaven (ruimte-tegels, het netwerk-overzicht) putten hieruit en voegen alleen eigen
// variaties toe via de opties. Geen logica: alleen tekeningen (SVG-strings).
//
// Richtlijn (eigenaar, 2026-12-26): iconen overal gebruiken, ook in het netwerk-overzicht.
// Nieuwe tekeningen komen hier, niet in een weergave.

export const TILE_BG = "#3b4048";

// Het vierkante kader van een apparaat: zelfde maat en achtergrond voor elke soort.
// `size` (px) is de weergavemaat; de tekening blijft in een vaste 48-eenheden-viewBox.
export function tile(inner, { size = 56, x = null, y = null } = {}) {
  const pos = x == null ? "" : ` x="${x}" y="${y}"`;
  return `<svg class="vcc-icon"${pos} width="${size}" height="${size}" viewBox="0 0 48 48"><rect class="vcc-icon-tile" x="2" y="2" width="44" height="44" rx="7" fill="${TILE_BG}"/>${inner}</svg>`;
}

// Radiator in het vierkante kader: een kader om het lijf, met vijf strepen (de buizen). Alle strepen
// staan altijd; de kleur toont hoe warm (heatColor, de warmtevraag), niet het aantal strepen. Met een
// kraankop bovenaan als er een kraan is: een ronde kop met het doel erin (zoals de oude kraan), of
// `valve: "mechanical"` voor een klein mechanisch kraantje bovenop (radiator zonder thermostaat). `label`
// is de tekst in de kop (bijvoorbeeld "21°"). `color` is de warmtekleur, grijs als hij uit staat.
export function radiatorGlyph({ color = "#8a8f98", valve = false, label = "" } = {}) {
  const frame = `<rect class="vcc-icon-frame vcc-icon-radiator" x="13" y="12" width="22" height="24" rx="2" fill="none" stroke="${color}" stroke-width="2"/>`;
  const fins = [0, 1, 2, 3, 4].map((j) =>
    `<rect class="vcc-icon-fin" x="${16.5 + j * 3.4}" y="15" width="2" height="18" rx="1" fill="${color}"/>`).join("");
  const text = label ? `<text class="vcc-icon-label" x="24" y="8.7" font-size="5.5" text-anchor="middle" font-weight="700" font-family="sans-serif" fill="#222">${label}</text>` : "";
  const knob = valve === true
    ? `<rect class="vcc-icon-valve" x="22.5" y="11" width="3" height="3" fill="${color}"/><circle class="vcc-icon-valve-head" cx="24" cy="7" r="6.5" fill="#e8e8e8" stroke="${color}" stroke-width="1.6"/>${text}`
    : "";
  // Mechanisch kraantje: een klein blokje met een steel, bovenop in het midden; geen thermostaatkop.
  const mech = valve === "mechanical"
    ? `<rect class="vcc-icon-valve-mech" x="19.5" y="8" width="9" height="4" rx="1" fill="${color}"/><rect class="vcc-icon-valve" x="22.5" y="11" width="3" height="3" fill="${color}"/>`
    : "";
  return `${frame}${fins}${knob}${mech}`;
}

// Elektrische kachel (Eurom, thermostaat): hetzelfde vierkante kader en de strepen als de radiator, in de
// elektrische kleur als hij aan staat, grijs als hij uit staat. De stand (Low/Medium/High) staat als tekst
// eronder op de kaart.
export function electricGlyph(stage = "off", { color = "var(--vcc-eurom)", grey = "var(--divider-color, #999)" } = {}) {
  const c = stage && stage !== "off" ? color : grey;
  const frame = `<rect class="vcc-icon-frame vcc-icon-electric" x="13" y="12" width="22" height="24" rx="2" fill="none" stroke="${c}" stroke-width="2"/>`;
  const fins = [0, 1, 2, 3, 4].map((j) =>
    `<rect class="vcc-icon-fin" x="${16.5 + j * 3.4}" y="15" width="2" height="18" rx="1" fill="${c}"/>`).join("");
  return `${frame}${fins}`;
}

// Vloerverwarming: een vloer (de balk onderin) met drie warmtestralen erboven.
// `color` kleurt de stralen; de kleur hoort bij de soort (elektrisch of CV).
export function floorGlyph(color = "var(--vcc-eurom)") {
  return `
        <path class="vcc-icon-ray" d="M13 26 q3 -4 0 -8 q-3 -4 0 -8" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
        <path class="vcc-icon-ray" d="M24 26 q3 -4 0 -8 q-3 -4 0 -8" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
        <path class="vcc-icon-ray" d="M35 26 q3 -4 0 -8 q-3 -4 0 -8" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
        <rect class="vcc-icon-floor" x="7" y="31" width="34" height="8" rx="2" fill="#8a8f98"/>`;
}

// De warmte-symbool van de Eurom in het netwerk-overzicht (radiatortje met golfjes). Dezelfde
// tekening als eerder in network.js; `stroke` is de kleur, de schaal en positie geeft de weergave.
export function euromSymbol(stroke = "#fff") {
  return `
        <path class="vcc-icon-eurom" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" d="M6 20v-8a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v8M5 20h14M8 11V8M12 11V8M16 11V8"/>
        <path class="vcc-icon-eurom-steam" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" d="M7 5.5c.7-.8.7-1.7 0-2.5M12 5.5c.7-.8.7-1.7 0-2.5M17 5.5c.7-.8.7-1.7 0-2.5"/>`;
}
