import { KINDS, placeNames } from '../../model/marsMap.js';

/**
 * Names on the map, as page elements over the picture. Which names fit is worked
 * out a few times a second; where they stand, every frame. They help the eye and
 * the mouse only: the same places are in the list beside the map.
 */
const WIDTH = { landing: 7.3, place: 6.9, wide: 9.4 };

export class MapLabels {
  /** @param {HTMLElement} root @param {(place: object) => void} onPick */
  constructor(root, onPick) {
    this.root = root;
    this.onPick = onPick;
    this.pool = new Map();
    this.shown = [];
    this.next = 0;
  }

  /**
   * @param {import('../../scene/views/MarsMapView.js').MarsMapView} view
   * @param {{landings: object[], places: object[], picked: object|null, names: boolean, sites: boolean}} what
   */
  draw(view, what) {
    const now = performance.now();
    if (now > this.next || this.what !== what) {
      this.next = now + 160;
      this.what = what;
      this.choose(view, what);
    }
    for (const { place, el, side, dx, dy } of this.shown) {
      const p = view.pixelOf(place.lat, place.lon);
      el.hidden = !p;
      if (!p) continue;
      const back = { middle: ' translateX(-50%)', left: ' translateX(-100%)', right: '' }[side];
      el.style.transform = `translate(${(p[0] + dx).toFixed(1)}px, ${(p[1] + dy).toFixed(1)}px)${back}`;
    }
  }

  choose(view, { landings, places, picked, names, sites }) {
    const [w, h] = view.size;
    const px = view.kmPerPixel;
    const before = new Set(this.shown.map((s) => s.place.id));
    const list = [];
    const add = (place, kind, weight, extra = {}) => {
      const at = view.pixelOf(place.lat, place.lon);
      if (!at || at[0] < -40 || at[1] < -20 || at[0] > w + 40 || at[1] > h + 20) return;
      list.push({
        place,
        kind,
        x: at[0],
        y: at[1],
        w: place.name.length * WIDTH[kind] + 4,
        // What is on the map stays on the map, unless something much more important arrives.
        weight: weight * (before.has(place.id) ? 1.35 : 1),
        ...extra,
      });
    };
    if (sites)
      for (const l of landings)
        add(l, 'landing', l.result === 'crew' ? 9e6 : l.result === 'worked' ? 4e6 : 2e6);
    if (names)
      for (const p of places) {
        const size = p.km / px;
        const famous = Boolean(p.text);
        // From far away only the famous ones: a map with every name says nothing.
        if (!famous && !p.wide && view.at.distance > 5200) continue;
        if (size < (famous ? 9 : p.wide ? 90 : 30) || size > Math.max(w, h) * (p.wide ? 3 : 1.7))
          continue;
        const centered = p.wide || size > 150;
        add(p, p.wide ? 'wide' : 'place', (famous ? 5e5 : 0) + p.km * (p.wide ? 0.4 : 1), {
          centered,
          room: size * 0.28,
        });
      }
    if (picked && !list.some((c) => c.place.id === picked.id))
      add(picked, picked.result ? 'landing' : 'place', 1e8);
    for (const c of list) if (picked && c.place.id === picked.id) c.weight = 1e8;
    const most = Math.round(Math.min(34, Math.max(9, (w * h) / 21000)));
    // Buttons and readings cover the corners.
    const covered = [
      [0, 0, 236, 58],
      [w - 66, 0, w, 226],
      [0, h - 56, Math.min(w, 390), h],
    ];
    const kept = placeNames(list, w, h, most, covered);
    const ids = new Set(kept.map((k) => k.place.id));
    for (const [id, el] of this.pool) if (!ids.has(id)) this.drop(id, el);
    this.shown = kept.map((k) => ({
      place: k.place,
      side: k.side,
      dx: k.dx,
      dy: k.dy,
      el: this.element(k, picked),
    }));
  }

  element({ place, kind, side }, picked) {
    let el = this.pool.get(place.id);
    if (!el) {
      el = document.createElement('button');
      el.type = 'button';
      el.tabIndex = -1;
      el.className = 'map-label';
      el.append(document.createElement('i'), document.createElement('span'));
      el.lastChild.textContent = place.name;
      el.title = place.result ? '' : (KINDS[place.code] ?? '');
      el.addEventListener('click', () => this.onPick(place));
      this.root.append(el);
      this.pool.set(place.id, el);
    }
    el.dataset.kind = kind;
    el.dataset.side = side;
    if (place.result) el.dataset.result = place.result;
    el.toggleAttribute('data-picked', picked?.id === place.id);
    return el;
  }

  drop(id, el) {
    el.remove();
    this.pool.delete(id);
  }

  /** The place whose marker is nearest to a pixel, if one is close. */
  near(view, x, y, reach = 24) {
    let best = null;
    for (const { place } of this.shown) {
      const p = view.pixelOf(place.lat, place.lon);
      if (!p) continue;
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (d < reach && (!best || d < best.d)) best = { d, place };
    }
    return best?.place ?? null;
  }

  clear() {
    for (const [id, el] of this.pool) this.drop(id, el);
    this.shown = [];
  }
}
