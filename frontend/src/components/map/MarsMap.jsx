import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAnnounce, useGraphics, useMotion } from '../../state/context.js';
import {
  HIGHLIGHTS,
  LANDINGS,
  coordinates,
  distanceKm,
  findPlaces,
  heightText,
  kmText,
  placeFrom,
  scaleBar,
} from '../../model/marsMap.js';
import { hasWebGL2 } from '../../scene/core/quality.js';
import SceneCanvas from '../scene/SceneCanvas.jsx';
import { Tabs, TabPanel } from '../ui/Tabs.jsx';
import { MapLabels } from './MapLabels.js';
import PlaceCard from './PlaceCard.jsx';
import FlatMap from './FlatMap.jsx';
import './MarsMap.css';

const DATA = `${import.meta.env.BASE_URL}scene/mars_places.json`;
const CREW = LANDINGS[0];
const TABS = [
  { id: 'landings', label: 'Landings' },
  { id: 'places', label: 'Places' },
];
/** How far above a place to stop, so that it fills a good part of the picture [km]. */
const viewOf = (p) => {
  if (p.id === 'crew') return { distance: 5.5, tilt: 1.02, heading: -0.95 };
  if (p.id === 'perseverance') return { distance: 6, tilt: 0.95, heading: -0.9 };
  if (p.name === 'Jezero') return { distance: 78, tilt: 0.42, heading: 0 };
  if (distanceKm(p, CREW) < 70 && p.km)
    return { distance: Math.max(4, p.km * 2.6), tilt: 0.7, heading: 0 };
  if (p.result) return { distance: 900, tilt: 0.35, heading: 0 };
  return {
    distance: Math.min(13000, Math.max(230, (p.km ?? 200) * 2.5)),
    tilt: p.km < 1500 ? 0.4 : 0.1,
    heading: 0,
  };
};
const EYE = ['Photo', 'Height'];

/** The map of Mars: every landing, every official name, and the ground at Jezero down to the metre. */
export default function MarsMap({ from, start = null, onClose }) {
  const { quality } = useGraphics();
  const { reduced } = useMotion();
  const announce = useAnnounce();
  const [can3d] = useState(hasWebGL2);
  const flat = !can3d || quality === 'off';
  const [places, setPlaces] = useState([]);
  const [picked, setPicked] = useState(() => LANDINGS.find((l) => l.id === start) ?? null);
  const [height, setHeight] = useState(null);
  const [heights, setHeights] = useState(false);
  const [layers, setLayers] = useState({
    names: true,
    sites: true,
    contours: false,
    grid: false,
    now: false,
  });
  const [menu, setMenu] = useState(false);
  const [tab, setTab] = useState('landings');
  const [query, setQuery] = useState('');
  const [ground, setGround] = useState('none');
  const [tilted, setTilted] = useState(false);

  const view = useRef(null);
  const labels = useRef(null);
  const labelRoot = useRef(null);
  const read = useRef({});
  const what = useRef(null);
  const picker = useRef(null);
  const picture = useRef(null);

  useEffect(() => {
    let gone = false;
    fetch(DATA)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((rows) => !gone && setPlaces(rows.map(placeFrom)))
      .catch(() => {}); // the landings still work without the names
    return () => {
      gone = true;
    };
  }, []);

  const famous = useMemo(
    () =>
      Object.keys(HIGHLIGHTS)
        .map((name) => places.find((p) => p.name === name))
        .filter(Boolean),
    [places],
  );
  const found = useMemo(() => findPlaces(query, [...LANDINGS, ...places]), [query, places]);

  const show = setPicked;
  // Read again when the finer survey of Jezero has arrived.
  useEffect(() => {
    setHeight(picked && view.current ? view.current.heightAt(picked.lat, picked.lon) : null);
  }, [picked, ground]);
  const go = useCallback(
    (place) => {
      show(place);
      view.current?.flyTo({ lat: place.lat, lon: place.lon, ...viewOf(place) });
      // On a phone the list is under the map: go back up to see where it flies.
      const top = picture.current?.getBoundingClientRect().top ?? 0;
      if (top < 0) picture.current.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
      announce(`Flying to ${place.name}.`);
    },
    [show, announce, reduced],
  );
  useEffect(() => {
    picker.current = show;
  }, [show]);

  // What the labels need, without redrawing the page for every frame.
  useEffect(() => {
    what.current = { landings: LANDINGS, places, picked, names: layers.names, sites: layers.sites };
  }, [places, picked, layers.names, layers.sites]);
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    v.ink = {
      heights: heights ? 1 : 0,
      contours: layers.contours ? 1 : 0,
      grid: layers.grid ? 1 : 0,
    };
    v.light = layers.now ? 'now' : 'reading';
  }, [heights, layers.contours, layers.grid, layers.now]);

  const load = useCallback(
    () =>
      import('../../scene/views/MarsMapView.js').then(({ MarsMapView }) => {
        const at = start && LANDINGS.find((l) => l.id === start);
        return new MarsMapView({
          reduced,
          start: at ? { lat: at.lat - 9, lon: at.lon - 12, distance: 9000 } : {},
          onFrame: (v) => {
            if (labelRoot.current && what.current) {
              labels.current ??= new MapLabels(labelRoot.current, (p) => picker.current(p));
              labels.current.draw(v, what.current);
            }
            readOut(read.current, v);
            setGround((g) => (g === v.ground ? g : v.ground));
            const t = v.want.tilt > 0.05;
            setTilted((was) => (was === t ? was : t));
          },
        });
      }),
    [reduced, start],
  );
  const onView = useCallback(
    (v) => {
      view.current = v;
      v.onTap = (x, y) => {
        const place = labels.current?.near(v, x, y);
        if (place) {
          picker.current(place);
          return;
        }
        const at = v.placeAt(x, y);
        if (at) picker.current({ id: 'spot', name: 'This spot', ...at });
      };
      if (start) {
        const at = LANDINGS.find((l) => l.id === start);
        if (at) v.flyTo({ lat: at.lat, lon: at.lon, ...viewOf(at) });
      }
    },
    [start],
  );
  useEffect(
    () => () => {
      labels.current?.clear();
      labels.current = null;
      view.current = null;
    },
    [load],
  );

  const act = (f) => () => view.current && f(view.current);
  const set = (key) => (e) => setLayers((l) => ({ ...l, [key]: e.target.checked }));
  const ref = (key) => (el) => {
    read.current[key] = el;
  };

  const rows = (list) => (
    <ul className="marsmap__list">
      {list.map((p) => (
        <li key={p.id}>
          <button type="button" aria-pressed={picked?.id === p.id} onClick={() => go(p)}>
            <i
              data-kind={p.result ? 'landing' : 'place'}
              data-result={p.result}
              aria-hidden="true"
            />
            <span>{p.name}</span>
            <small>
              {p.result === 'crew'
                ? 'Jezero Crater'
                : p.result
                  ? `${p.when.slice(-4)} · ${p.result === 'worked' ? p.by : p.result === 'lost' ? 'lost' : 'went silent'}`
                  : kmText(p.km)}
            </small>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <section className="marsmap" aria-labelledby="map-title">
      <div ref={picture} className="marsmap__picture">
        {flat ? (
          <FlatMap picked={picked} onPick={show} />
        ) : (
          <>
            <SceneCanvas
              className="marsmap__scene"
              load={load}
              onView={onView}
              interactive
              label="Map of Mars. Arrow keys move it, plus and minus zoom, shift with the arrow keys turns and tilts it, N turns north up. The list beside the map has the same places."
            />
            <div ref={labelRoot} className="marsmap__labels" aria-hidden="true" />
            <div className="marsmap__top">
              <div className="seg" role="group" aria-label="Colours of the map">
                {EYE.map((name, i) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={heights === Boolean(i)}
                    onClick={() => setHeights(Boolean(i))}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <div className="marsmap__layers">
                <button
                  type="button"
                  className="tool"
                  aria-expanded={menu}
                  aria-controls="map-layers"
                  onClick={() => setMenu(!menu)}
                >
                  Layers
                </button>
                <div id="map-layers" role="group" aria-label="Layers" hidden={!menu}>
                  {[
                    ['sites', 'Landings'],
                    ['names', 'Names of places'],
                    ['contours', 'Contour lines'],
                    ['grid', 'Latitude and longitude'],
                    ['now', 'Sunlight as it is right now'],
                  ].map(([key, text]) => (
                    <label key={key}>
                      <input type="checkbox" checked={layers[key]} onChange={set(key)} />
                      {text}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="marsmap__zoom" role="group" aria-label="Move the map">
              <button
                type="button"
                className="tool"
                aria-label="Zoom in"
                onClick={act((v) => v.zoom(0.5))}
              >
                +
              </button>
              <button
                type="button"
                className="tool"
                aria-label="Zoom out"
                onClick={act((v) => v.zoom(2))}
              >
                −
              </button>
              <button
                type="button"
                className="tool"
                aria-label="North up"
                onClick={act((v) => v.north())}
              >
                <svg
                  ref={ref('needle')}
                  viewBox="0 0 20 20"
                  width="20"
                  height="20"
                  aria-hidden="true"
                >
                  <path d="M10 2 13.4 10H6.6Z" fill="var(--color-accent)" />
                  <path d="M10 18 6.6 10h6.8Z" fill="currentColor" opacity=".7" />
                </svg>
              </button>
              <button
                type="button"
                className="tool"
                aria-pressed={tilted}
                aria-label="Tilted view"
                onClick={act((v) => {
                  v.stop();
                  v.want.tilt = tilted ? 0 : Math.min(1, v.maxTilt);
                })}
              >
                3D
              </button>
            </div>
            <div className="marsmap__foot">
              <p className="marsmap__scale" aria-hidden="true">
                <i ref={ref('bar')} />
                <span ref={ref('scale')} />
              </p>
              <p className="marsmap__read">
                <span ref={ref('where')} />
                <span ref={ref('high')} />
                <span ref={ref('away')} />
              </p>
              {(heights || layers.contours) && (
                <p className="marsmap__key">
                  {heights && (
                    <>
                      <span ref={ref('low')} />
                      <i ref={ref('ramp')} />
                      <span ref={ref('top')} />
                    </>
                  )}
                  {layers.contours && <span ref={ref('contour')} />}
                </p>
              )}
            </div>
            {ground === 'loading' && (
              <p className="marsmap__note" role="status">
                Getting the survey of Jezero Crater…
              </p>
            )}
            {ground === 'failed' && (
              <p className="marsmap__note" role="status">
                The close-up of Jezero did not load.{' '}
                <button type="button" className="link-button" onClick={act((v) => v.loadGround())}>
                  Try again
                </button>
              </p>
            )}
          </>
        )}
      </div>
      <aside className="marsmap__panel">
        <div className="marsmap__head">
          <h1 id="map-title" tabIndex={-1}>
            Map of Mars
          </h1>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
            {from === 'debrief' ? 'Back to results' : 'Back to planning'}
          </button>
        </div>
        <label className="marsmap__find">
          <span>Find a place</span>
          <input
            type="search"
            id="map-find"
            className="input"
            autoComplete="off"
            spellCheck="false"
            placeholder="Olympus Mons, Gale, Viking…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && found.length) go(found[0]);
            }}
          />
        </label>
        {query.trim() ? (
          <div role="status" className="marsmap__found">
            {found.length ? rows(found) : <p>No place on Mars has a name like that.</p>}
          </div>
        ) : (
          <>
            {picked && <PlaceCard place={picked} height={height} onGo={go} />}
            <Tabs
              label="Places on the map"
              idPrefix="map"
              tabs={TABS}
              value={tab}
              onChange={setTab}
            />
            <TabPanel idPrefix="map" id={tab}>
              {tab === 'landings' && rows(LANDINGS)}
              {tab === 'places' && (
                <>
                  {rows(famous)}
                  {places.length > 0 && (
                    <p className="marsmap__more">
                      The map and the search know all {places.length.toLocaleString('en-US')}{' '}
                      official names of landforms on Mars.
                    </p>
                  )}
                </>
              )}
            </TabPanel>
          </>
        )}
        {!flat && (
          <p className="marsmap__help">
            Drag to move. Scroll or pinch to zoom. Turn and tilt with two fingers, or with the right
            mouse button. Tap anywhere to read its height.
          </p>
        )}
      </aside>
    </section>
  );
}

/** Numbers around the map, written straight to the page a few times a second. */
function readOut(el, v) {
  if (el.needle) el.needle.style.transform = `rotate(${-v.at.heading}rad)`;
  const now = performance.now();
  if (now < (el.next ?? 0)) return;
  el.next = now + 90;
  const text = (key, t) => {
    if (el[key] && el[key].textContent !== t) el[key].textContent = t;
  };
  const bar = scaleBar(v.kmPerPixel);
  if (el.bar) el.bar.style.width = `${bar.width.toFixed(0)}px`;
  text('scale', bar.text);
  const p = v.pointer ? v.placeAt(...v.pointer) : { lat: v.at.lat, lon: v.at.lon };
  const digits = v.at.distance < 40 ? 4 : v.at.distance < 900 ? 2 : 1;
  text('where', p ? coordinates(p, digits) : 'Sky');
  text('high', p ? heightText(v.heightAt(p.lat, p.lon)) : '');
  text('away', p ? `${kmText(distanceKm(p, CREW))} from your crew` : '');
  if (el.ramp && v.rampCss) {
    const [lo, hi, a, b] = v.span;
    const css = v.rampCss(a, b);
    if (el.css !== css) {
      el.css = css;
      el.ramp.style.background = css;
    }
    const km = (q) => `${q < 0 ? '−' : ''}${Math.abs(q).toFixed(hi - lo < 6 ? 1 : 0)} km`;
    text('low', km(lo));
    text('top', km(hi));
  }
  if (v.steps)
    text(
      'contour',
      `Lines every ${v.steps.contour >= 1 ? `${v.steps.contour} km` : `${Math.round(v.steps.contour * 1000)} m`}`,
    );
}
