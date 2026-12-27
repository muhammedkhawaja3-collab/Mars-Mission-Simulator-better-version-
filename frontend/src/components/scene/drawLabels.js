/**
 * Labels that follow points in the 3D picture. Moved directly, not through React, so they never lag.
 * @param {HTMLElement|null} host @param {object[]} labels
 * @param {number} [covered] Share of the right edge that a panel covers.
 */
export function drawLabels(host, labels, covered = 0) {
  if (!host) return;
  const end = host.clientWidth * (1 - covered);
  const seen = new Set();
  for (const l of labels) {
    seen.add(l.id);
    let el = host.querySelector(`[data-id="${l.id}"]`);
    if (!el) {
      el = document.createElement('span');
      el.className = 'scene-label';
      el.dataset.id = l.id;
      host.append(el);
    }
    if (l.kind) el.dataset.kind = l.kind;
    if (l.ship) el.dataset.ship = l.ship; // names of ships can be clicked in the flight
    if (l.color) el.style.setProperty('--ship', l.color);
    if (el.textContent !== l.text) {
      el.textContent = l.text;
      el.hidden = false;
      el.wide = el.offsetWidth; // only measured when the words change
    }
    // Near the right edge the name goes on the other side of its point.
    const x = (l.x / 100) * host.clientWidth;
    el.dataset.side = x < end + 8 && x + el.wide > end ? 'left' : '';
    el.style.left = `${l.x.toFixed(2)}%`;
    el.style.top = `${l.y.toFixed(2)}%`;
    el.hidden = false;
  }
  host.querySelectorAll('.scene-label').forEach((el) => {
    if (!seen.has(el.dataset.id)) el.hidden = true;
  });
}
