// Tijdelijk dev-paneel voor het UI-herontwerp (fase 4e). Lege shell: bewijst dat de nieuwe
// sidebar-entry werkt en dezelfde data gebruikt als het bestaande paneel (vcc-panel.js). Geen
// framework, geen bundler - verdwijnt weer zodra de echte schermindeling klaar is.

const DOMAIN = "virtual_climate_controller";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (v, digits = 0, unit = "") =>
  v === null || v === undefined || Number.isNaN(Number(v)) ? "–" : `${Number(v).toLocaleString("nl", { minimumFractionDigits: digits, maximumFractionDigits: digits })}${unit}`;

class VccPanelDev extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._rooms = null;
    this._house = null;
    this._error = null;
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._init();
  }

  set narrow(v) { this.toggleAttribute("narrow", !!v); }
  set panel(p) { this._panel = p; }

  async _init() {
    this._render();
    try {
      const [rooms, house] = await Promise.all([
        this._hass.callWS({ type: `${DOMAIN}/panel/rooms` }),
        this._hass.callWS({ type: `${DOMAIN}/panel/house` }),
      ]);
      this._rooms = rooms.rooms || [];
      this._house = house;
    } catch (err) {
      this._error = err?.message || String(err);
    }
    this._render();
  }

  _render() {
    const outdoorSource = this._house ? (this._house.outdoor_weather || this._house.outdoor_sensor || "–") : "–";
    const rows = (this._rooms || []).map((r) => `
      <tr>
        <td>${esc(r.name ?? r.key ?? "–")}</td>
        <td>${fmt(r.demand_percent, 0, "%")}</td>
        <td>${fmt(r.expected_demand_percent, 0, "%")}</td>
        <td>${fmt(r.share_percent, 0, "%")}</td>
      </tr>`).join("");

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; padding: 16px 24px; font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif); color: var(--primary-text-color); }
        h1 { font-size: 1.3em; margin: 0 0 4px; }
        .sub { color: var(--secondary-text-color); margin: 0 0 16px; }
        .outdoor { margin: 0 0 16px; }
        table { border-collapse: collapse; width: 100%; max-width: 640px; }
        th, td { text-align: left; padding: 6px 12px; border-bottom: 1px solid var(--divider-color, #ddd); }
        th { color: var(--secondary-text-color); font-weight: 500; }
        .error { color: var(--error-color, #c62828); }
      </style>
      <h1>VCC (nieuw) — fase 0</h1>
      <p class="sub">Lege shell voor het UI-herontwerp: deze pagina bewijst dat de nieuwe sidebar-entry
        werkt en dezelfde data gebruikt als het bestaande paneel. De echte schermindeling komt in
        latere fases.</p>
      ${this._error
        ? `<p class="error">Ophalen is mislukt: ${esc(this._error)}</p>`
        : `<p class="outdoor">Buitentemperatuurbron van het huis: <strong>${esc(outdoorSource)}</strong></p>
           <table>
             <thead><tr><th>Ruimte</th><th>Vraag nu</th><th>Verwachte vraag</th><th>Aandeel</th></tr></thead>
             <tbody>${rows || `<tr><td colspan="4">${this._rooms ? "Geen ruimtes gevonden." : "Laden…"}</td></tr>`}</tbody>
           </table>`}
    `;
  }
}

customElements.define("vcc-panel-dev", VccPanelDev);
