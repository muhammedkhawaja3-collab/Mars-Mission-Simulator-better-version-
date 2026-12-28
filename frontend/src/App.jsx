import { useCallback, useEffect, useMemo, useRef } from 'react';
import MotionProvider from './state/MotionProvider.jsx';
import GraphicsProvider from './state/GraphicsProvider.jsx';
import SoundProvider from './state/SoundProvider.jsx';
import MissionProvider from './state/MissionProvider.jsx';
import { actions } from './state/missionReducer.js';
import {
  useMissionDispatch,
  useMissionResults,
  useMissionState,
  useSound,
} from './state/context.js';
import { chosenShip } from './model/trips.js';
import { lineUp } from './model/lineup.js';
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
import './App.css';

/** Heading that receives focus when a phase starts, so keyboard and screen-reader users land on it. */
const PHASE_HEADING = { setup: 'config-title', flight: 'flight-title', debrief: 'debrief-title' };

/** Page switch: plan → flight → results. `now` is an injectable clock for the 2D replay (tests). */
function MissionControl({ now }) {
  const { phase, ui } = useMissionState();
  const results = useMissionResults();
  const { fleet, player } = results;
  const dispatch = useMissionDispatch();
  const { wake } = useSound();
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

  const onFly = useCallback(() => {
    wake(); // browsers only let sound start from a click
    dispatch(actions.launch(ship?.key));
  }, [dispatch, ship, wake]);
  const onHome = useCallback(() => dispatch(actions.reset()), [dispatch]);

  return (
    <div id="top">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <Header phase={phase} onHome={onHome} />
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
            <CompareView />
            <Accuracy />
          </>
        )}
        {phase === 'flight' && <FlightPhase key={ui.launchId} now={now} />}
        {phase === 'debrief' && <Debrief />}
      </main>
      <footer className="app-footer">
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
        <SoundProvider>
          <MissionProvider initial={initialState}>
            <LiveAnnouncer>
              <MissionControl now={now} />
            </LiveAnnouncer>
          </MissionProvider>
        </SoundProvider>
      </GraphicsProvider>
    </MotionProvider>
  );
}
