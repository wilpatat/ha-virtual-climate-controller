// Welk bestaand element hoort bij welk nieuw element? Op wat het is (soort en sleutel), niet op de plek:
// anders schuift alles na een nieuw of verdwenen onderdeel een plek op en wordt het omgebouwd tot iets
// anders, wat je ziet als knipperen en wegschuivende balken. Puur, getest in tests/js.
export function matchChildren(oldKeys, newKeys) {
  const free = new Map();
  oldKeys.forEach((key, i) => { if (!free.has(key)) free.set(key, []); free.get(key).push(i); });
  return newKeys.map((key) => free.get(key)?.shift() ?? -1);
}

const KEY_ATTRS = ["data-key", "id", "data-room", "data-view", "data-device", "data-entry"];

export function nodeKey(node) {
  if (node.nodeType !== 1) return `#${node.nodeType}`;
  const attr = KEY_ATTRS.map((a) => node.getAttribute(a)).find((v) => v) || "";
  const cls = (node.getAttribute("class") || "").split(" ")[0];
  return `${node.tagName}|${cls}|${attr}`;
}
