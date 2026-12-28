import { useCallback, useEffect, useMemo, useRef } from 'react';
import MotionProvider from './state/MotionProvider.jsx';
import GraphicsProvider from './state/GraphicsProvider.jsx';
import MissionProvider from './state/MissionProvider.jsx';
import { actions } from './state/missionReducer.js';
import { useMissionDispatch, useMissionResults, useMissionState } from './state/context.js';
import { chosenShip } from './model/trips.js';
import { lineUp } from './model/lineup.js';
import useBackButton from './hooks/useBackButton.js';
import usePwaInstall from './hooks/usePwaInstall.js';
import { STATIC_COPY } from './lib/host.js';
import LiveAnnouncer from './components/ui/LiveAnnouncer.jsx';
import Header from './components/layout/Header.jsx';
import InstallBanner from './components/layout/InstallBanner.jsx';
import Hero from './components/home/Hero.jsx';
import NowStrip from './components/home/NowStrip.jsx';
import PlanView from './components/plan/PlanView.jsx';
import CompareView from './components/setup/CompareView.jsx';
import Accuracy from './components/accuracy/Accuracy.jsx';
import FlightPhase from './components/flight/FlightPhase.jsx';
import Debrief from './components/debrief/Debrief.jsx';
import MarsMap from './components/map/MarsMap.jsx';
import MapTeaser from './components/map/MapTeaser.jsx';
import './App.css';

/** Heading that receives focus when a phase starts, so keyboard and screen-reader users land on it. */
const PHASE_HEADING = {
  setup: 'config-title',
  flight: 'flight-title',
  debrief: 'debrief-title',
  map: 'map-title',
};

/** Page switch: plan → flight → results. `now` is an injectable clock for the 2D replay (tests). */
function MissionControl({ now }) {
  const { phase, ui } = useMissionState();
  const results = useMissionResults();
  const { fleet, player } = results;
  const dispatch = useMissionDispatch();
  const install = usePwaInstall({
    ready: !STATIC_COPY && ui.missionsFlown > 0 && phase !== 'flight',
  });
  const lastPhase = useRef(phase);
  const ships = useMemo(() => (player ? [...fleet, player] : fleet), [fleet, player]);
  const ship = chosenShip(ships, ui.shipKey, results.rockets);
  const flying = useMemo(() => lineUp(results, ui.shipKey).flying.length, [results, ui.shipKey]);

  useEffect(() => {
    if (lastPhase.current === phase) return;
    lastPhase.current = phase;
    if (phase !== 'flight') window.scrollTo?.({ top: 0 });
    const el = document.getElementById(PHASE_HEADING[phase]);
    if (el) {
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
      el.focus({ preventScroll: phase === 'flight' });
    }
  }, [phase]);

  const onFly = useCallback(() => dispatch(actions.launch(ship?.key)), [dispatch, ship]);
  const onHome = useCallback(() => dispatch(actions.reset()), [dispatch]);
  const onMap = useCallback(() => dispatch(actions.openMap()), [dispatch]);
  const onCloseMap = useCallback(() => dispatch(actions.closeMap()), [dispatch]);
  useBackButton(phase, phase === 'map' ? onCloseMap : onHome);

  return (
    <div id="top">
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          e.preventDefault(); // no new step in the history: Back belongs to the app
          document.getElementById('main')?.focus();
        }}
      >
        Skip to main content
      </a>
      <Header phase={phase} onHome={onHome} onMap={onMap} />
      <main id="main" tabIndex={-1}>
        {phase === 'setup' && (
          <>
            <Hero
              shipName={ship?.spoken ?? ''}
              count={flying}
              canFly={Boolean(ship && !ship.failed)}
              onFly={onFly}
            />
            <NowStrip />
            <PlanView onFly={onFly} count={flying} />
            <MapTeaser onOpen={onMap} />
            <CompareView />
            <Accuracy />
          </>
        )}
        {phase === 'flight' && <FlightPhase key={ui.launchId} now={now} />}
        {phase === 'debrief' && <Debrief />}
        {phase === 'map' && (
          <MarsMap from={ui.map?.from} start={ui.map?.place} onClose={onCloseMap} />
        )}
      </main>
      <footer className="app-footer" hidden={phase === 'map'}>
        <div className="container">
          <p>
            A learning tool, not for real mission planning. Costs and success figures are estimates,
            and events on the way are drawn at random.
          </p>
        </div>
      </footer>
      {install.visible && (
        <InstallBanner
          instruction={install.instruction}
          canPrompt={install.canPrompt}
          onInstall={install.install}
          onDismiss={install.dismiss}
        />
      )}
    </div>
  );
}

export default function App({ now, initialState }) {
  return (
    <MotionProvider>
      <GraphicsProvider>
        <MissionProvider initial={initialState}>
          <LiveAnnouncer>
            <MissionControl now={now} />
          </LiveAnnouncer>
        </MissionProvider>
      </GraphicsProvider>
    </MotionProvider>
  );
}
