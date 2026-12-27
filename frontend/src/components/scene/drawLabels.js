/** Labels that follow points in the 3D picture. Moved directly, not through React, so they never lag. */
export function drawLabels(host, labels) {
  if (!host) return;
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
    if (el.textContent !== l.text) el.textContent = l.text;
    el.style.left = `${l.x.toFixed(2)}%`;
    el.style.top = `${l.y.toFixed(2)}%`;
    el.hidden = false;
  }
  host.querySelectorAll('.scene-label').forEach((el) => {
    if (!seen.has(el.dataset.id)) el.hidden = true;
  });
}
