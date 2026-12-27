import { useCallback, useEffect, useRef } from 'react';
import { useMotion } from '../../state/context.js';

/** Loads the hangar with one ship in it. */
export function useHangar(rocket) {
  const { reduced } = useMotion();
  const view = useRef(null);
  const latest = useRef(rocket);
  useEffect(() => {
    latest.current = rocket;
  }, [rocket]);
  const load = useCallback(
    () =>
      Promise.all([
        import('../../scene/views/HangarView.js'),
        import('../../scene/ships/buildShip.js'),
      ]).then(([h, b]) => {
        const v = new h.HangarView({ spec: b.specFor(latest.current), reduced });
        v.specFor = b.specFor;
        return v;
      }),
    [reduced],
  );
  const onView = useCallback((v) => {
    view.current = v;
  }, []);
  // Rebuild the ship when its parts change, not on every render.
  const key = JSON.stringify([
    rocket.key,
    rocket.propellant ?? 0,
    rocket.propellantCapacity ?? 0,
    rocket.engineFamily,
    rocket.color,
    rocket.parts,
  ]);
  useEffect(() => {
    const v = view.current;
    if (v?.table) v.setShip(v.specFor(latest.current));
  }, [key]);
  return { load, onView };
}
