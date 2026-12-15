// Pure logic for the Huis-overzicht's aanvoer/retour-hoofdleiding: no DOM, no SVG strings,
// so it can be unit-tested on its own (see tests/js/test_vcc_pipes.mjs) instead of only
// being checked by eye in a browser screenshot after every change.
//
// Each "section" is one floor block (or the "Geen verdieping" restgroep), given top to
// bottom in the order they will be rendered. A section only needs to say:
//   - open: whether its cards are currently shown (not collapsed).
//   - bodyHeight: the full height of its card area, when open (ignored otherwise).
//   - lastBranchY: where, within that card area, the horizontal branch to the LAST row of
//     cards sits (so the pipe can stop exactly there for the very last section).
//
// The rule that caused the reported bugs, made explicit here instead of guessed at per
// section while rendering:
//   - Every section's header gets a full-height pipe stub, whether or not it is open.
//   - A section that is NOT the last one always gets a full-height body segment (if open)
//     and a connector segment to the next section -- regardless of whether THAT section is
//     collapsed: the connector is what keeps the line unbroken between floors.
//   - The LAST section (the lowest floor, or "Geen verdieping" when it is the final group)
//     never gets a segment beyond its own last horizontal branch, and gets no connector
//     at all: the pipe must stop there, not run on into empty space below it.
export function buildRiserSegments(sections, { headerHeight, connectorHeight }) {
  const segments = [];
  sections.forEach((section, i) => {
    const isLast = i === sections.length - 1;
    segments.push({ section: i, part: "header", height: headerHeight });
    if (section.open) {
      const height = isLast ? section.lastBranchY : section.bodyHeight;
      segments.push({ section: i, part: "body", height });
    }
    if (!isLast) {
      segments.push({ section: i, part: "connector", height: connectorHeight });
    }
  });
  return segments;
}
