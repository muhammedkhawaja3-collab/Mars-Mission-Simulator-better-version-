import { Suspense, lazy, useState } from 'react';
import { actions } from '../../state/missionReducer.js';
import {
  useGraphics,
  useMissionDispatch,
  useMissionResults,
  useMissionState,
} from '../../state/context.js';
import { chosenShip } from '../../model/trips.js';
import { hasWebGL2 } from '../../scene/core/quality.js';
import RaceReplay from './RaceReplay.jsx';

const FlightScreen = lazy(() => import('./FlightScreen.jsx'));

/** The flight in 3D, or as a flat replay where 3D is not available. */
export default function FlightPhase({ now }) {
  const { ui } = useMissionState();
  const { fleet, player } = useMissionResults();
  const { quality } = useGraphics();
  const dispatch = useMissionDispatch();
  const [can3d] = useState(hasWebGL2);
  const [flat, setFlat] = useState(false);
  const ships = player ? [...fleet, player] : fleet;
  const picked = chosenShip(ships, ui.shipKey);
  const ship = picked && !picked.failed ? picked : ships.find((r) => !r.failed);
  if (!can3d || flat || quality === 'off' || !ship) return <RaceReplay now={now} />;
  return (
    <Suspense
      fallback={
        <div className="flight-boot" role="status">
          Getting the flight ready…
        </div>
      }
    >
      <FlightScreen
        rocket={ship}
        onDone={() => dispatch(actions.flightDone())}
        onExit={() => dispatch(actions.reset())}
        onFlat={() => setFlat(true)}
      />
    </Suspense>
  );
}
