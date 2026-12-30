// Eén stijl voor alle invoervelden en keuzelijsten (richtlijn 12.15): zelfde hoogte, hoeken, rand,
// achtergrond en focuskleur als de knoppen en kaarten. :where() houdt het gewicht laag, zodat een
// eigen breedte of uitlijning van een veld voorgaat.
const CHEVRON = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 4.5 6 8l3.5-3.5' fill='none' stroke='%239e9e9e' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")";

export const FIELD_CSS = `
  :where(select, textarea, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=color])) {
    font: inherit; font-size: 0.95em; box-sizing: border-box; min-height: 36px; max-width: 100%; padding: 6px 10px;
    border: 1px solid var(--divider-color, rgba(127,127,127,.35)); border-radius: 8px;
    background-color: var(--card-background-color, #1c1c1c); color: var(--primary-text-color, #e1e1e1);
    transition: border-color .15s, box-shadow .15s; }
  :where(select) { appearance: none; -webkit-appearance: none; padding-right: 30px; cursor: pointer;
    background-image: ${CHEVRON}; background-repeat: no-repeat; background-position: right 9px center; }
  :where(select) option, :where(select) optgroup { background: var(--card-background-color, #1c1c1c); color: var(--primary-text-color, #e1e1e1); }
  :where(select, textarea, input:not([type=checkbox]):not([type=radio]):not([type=range])):hover:not(:disabled) {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 55%, var(--divider-color, #555)); }
  :where(select, textarea, input:not([type=checkbox]):not([type=radio]):not([type=range])):focus-visible,
  :where(input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea):focus {
    outline: none; border-color: var(--primary-color, #03a9f4);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary-color, #03a9f4) 30%, transparent); }
  :where(select, textarea, input):disabled { opacity: .5; cursor: default; }
  :where(input[type=checkbox], input[type=radio]) { accent-color: var(--primary-color, #03a9f4); width: 16px; height: 16px; }
  :where(input[type=range]) { accent-color: var(--primary-color, #03a9f4); }
  :where(input[type=file]) { font: inherit; font-size: 0.9em; color: var(--secondary-text-color, #9e9e9e); max-width: 100%; }
  /* De zoekbare kiezer van Home Assistant: zelfde rand, hoeken en achtergrond als de andere velden. */
  ha-entity-picker { border: 1px solid var(--divider-color, rgba(127,127,127,.35)); border-radius: 8px;
    --ha-color-form-background: var(--card-background-color, #1c1c1c); --ha-color-border-neutral-loud: transparent;
    --ha-border-radius-sm: 7px; transition: border-color .15s, box-shadow .15s; }
  ha-entity-picker:hover { border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 55%, var(--divider-color, #555)); }
  ha-entity-picker:focus-within { border-color: var(--primary-color, #03a9f4); box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary-color, #03a9f4) 30%, transparent); }
  :where(input[type=file])::file-selector-button { font: inherit; margin-right: 10px; padding: 6px 12px; border-radius: 16px; cursor: pointer;
    border: 1px solid var(--divider-color, rgba(127,127,127,.35)); background: var(--card-background-color, #1c1c1c); color: var(--primary-text-color, #e1e1e1); }
`;
