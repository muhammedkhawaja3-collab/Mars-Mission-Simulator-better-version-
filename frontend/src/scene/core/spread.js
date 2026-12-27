/**
 * Moves ship names apart when they would cover each other: down, or up again
 * where the picture ends. Planet names stay where they are.
 * Positions are percentages of the picture; sizes are pixels.
 * @param {Array<{x:number, y:number, text:string, kind?:string}>} labels Changed in place.
 */
export function spread(labels, width, height, line = 23) {
  // Ship names sit on a dark tag with a dot.
  const wide = (l) => (l.kind === 'ship' ? 42 : 12) + l.text.length * 7.2;
  const left = (l) => (l.x / 100) * width;
  const beside = (a, b) => left(a) < left(b) + wide(b) && left(b) < left(a) + wide(a);
  const step = (line * 100.01) / height;
  const hits = (a, b) => beside(a, b) && Math.abs(a.y - b.y) * height < line * 100;
  const placed = labels.filter((l) => l.kind !== 'ship');
  const ships = labels.filter((l) => l.kind === 'ship').sort((a, b) => a.y - b.y);
  for (const l of ships) {
    for (let i = 0; i < 6; i++) {
      const other = placed.find((p) => hits(l, p));
      if (!other) break;
      l.y = other.y + step;
    }
    placed.push(l);
  }
  const end = 100 - (line * 55) / height;
  let below = null;
  for (const l of ships.sort((a, b) => b.y - a.y)) {
    if (l.y > end && l.y < 100 + 6 * step) l.y = end;
    if (below && hits(l, below)) l.y = below.y - step;
    if (l.y > end - 6 * step) below = l;
  }
  return labels;
}
