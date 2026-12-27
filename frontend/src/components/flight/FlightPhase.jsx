import { Suspense, lazy, useCallback, useMemo, useState } from 'react';
import { actions } from '../../state/missionReducer.js';
import {
  useGraphics,
  useMissionDispatch,
  useMissionResults,
  useMissionState,
} from '../../state/context.js';
import { lineUp } from '../../model/lineup.js';
import { hasWebGL2 } from '../../scene/core/quality.js';
import RaceReplay from './RaceReplay.jsx';

const FlightScreen = lazy(() => import('./FlightScreen.jsx'));

/** The flight in 3D, or as a flat replay where 3D is not available. */
export default function FlightPhase({ now }) {
  const { ui } = useMissionState();
  const results = useMissionResults();
  const { quality } = useGraphics();
  const dispatch = useMissionDispatch();
  const [can3d] = useState(hasWebGL2);
  const [flat, setFlat] = useState(false);
  const [first] = useState(ui.shipKey); // who flies is settled at launch, not when you change ships
  const { start, flying } = useMemo(() => lineUp(results, first), [results, first]);
  const ride = useCallback((key) => dispatch(actions.setShip(key)), [dispatch]);
  if (!can3d || flat || quality === 'off' || !start) return <RaceReplay now={now} />;
  return (
    <Suspense
      fallback={
        <div className="flight-boot" role="status">
          Getting the flight ready…
        </div>
      }
    >
      <FlightScreen
        rockets={flying}
        start={start.key}
        onRide={ride}
        onDone={() => dispatch(actions.flightDone())}
        onExit={() => dispatch(actions.reset())}
        onFlat={() => setFlat(true)}
      />
    </Suspense>
  );
}
