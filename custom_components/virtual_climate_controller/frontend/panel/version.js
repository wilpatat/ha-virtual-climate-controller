// The version in the house card. New versions come from the update entity HACS makes for this repository,
// so the panel asks nothing outside Home Assistant.

// The release page of this repository, or the repository itself (a download of a commit).
const REPO = /\/ha-virtual-climate-controller(\/|$)/;
export const RELEASES_URL = "https://github.com/wilpatat/ha-virtual-climate-controller/releases";
const STORE_QUERY = "_my_redirect/hacs_repository?owner=wilpatat&repository=ha-virtual-climate-controller&category=integration";

// The page of VCC in HACS, which newer Home Assistant calls Marketplace. Null where there is none or the
// user may not open it (only administrators get the panel).
export function storePath(panels) {
  const panel = ["marketplace", "hacs"].find((name) => panels?.[name]);
  return panel ? `/${panel}/${STORE_QUERY}` : null;
}

export function parseVersion(text) {
  const match = /^v?(\d+\.\d+\.\d+)(?:(a|b|rc)(\d+))?$/.exec(String(text || "").trim());
  if (!match) return null;
  const [, number, kind, serial] = match;
  return { number, pre: kind ? `${kind === "b" ? "beta" : kind === "a" ? "alpha" : "rc"} ${serial}` : null };
}

// `known` is false without a HACS update entity (a manual install): then nothing is said about updates.
export function updateInfo(states) {
  const found = Object.entries(states || {}).filter(([id, s]) => id.startsWith("update.")
    && REPO.test(String(s?.attributes?.release_url || "")));
  // A left-over entity of an earlier download stays unavailable: take one that says something.
  const entry = found.find(([, s]) => s.state === "on" || s.state === "off") || found[0];
  if (!entry) return { known: false, entityId: null, latest: null };
  const [entityId, s] = entry;
  const latest = s.state === "on" ? parseVersion(s.attributes.latest_version) : null;
  return { known: s.state === "on" || s.state === "off", entityId, latest };
}
