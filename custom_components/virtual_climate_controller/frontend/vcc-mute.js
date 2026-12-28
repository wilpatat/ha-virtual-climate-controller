// Dempen van meldingen op het Huis-overzicht (eigenaar, 2026-12-24).
//
// Een gedempte melding (een rij in Aandacht) verdwijnt uit beeld zolang dezelfde storing duurt.
// Zodra de melding zelf weg is (het apparaat is weer bereikbaar, de ruimte heeft weer een
// temperatuur), vervalt de demping: een nieuwe storing komt dan gewoon weer in beeld.
// De demping staat per browser (localStorage), net als de andere paneel-voorkeuren.

export const MUTE_STORAGE_KEY = "vcc-panel.muted.v1";

// Leest de gedempte sleutels; faalt de opslag (privévenster, geblokkeerd), dan niets gedempt.
export const loadMuted = (storage = globalThis.localStorage) => {
  try {
    const data = JSON.parse(storage.getItem(MUTE_STORAGE_KEY));
    return data && typeof data === "object" ? data : {};
  } catch (e) {
    return {};
  }
};

export const saveMuted = (muted, storage = globalThis.localStorage) => {
  try {
    storage.setItem(MUTE_STORAGE_KEY, JSON.stringify(muted));
  } catch (e) {
    // Zonder opslag blijft de demping tot het verversen van de pagina; dat is geen fout.
  }
};

// Houdt alleen de demping over die nog bij een actuele melding hoort. Een demping van een
// storing die voorbij is, vervalt hier.
export const pruneMuted = (muted, currentKeys) => {
  const keep = {};
  for (const key of Object.keys(muted || {})) {
    if (currentKeys.has(key)) keep[key] = true;
  }
  return keep;
};

// Splitst de meldingen in wat in beeld blijft en wat gedempt is.
export const splitMuted = (items, muted) => ({
  shown: items.filter((item) => !muted[item.key]),
  hidden: items.filter((item) => muted[item.key]),
});
