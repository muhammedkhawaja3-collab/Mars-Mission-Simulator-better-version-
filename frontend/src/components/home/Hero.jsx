import { useCallback } from 'react';
import { useMotion } from '../../state/context.js';
import Button from '../ui/Button.jsx';
import SceneCanvas from '../scene/SceneCanvas.jsx';
import './Hero.css';

const POSTER = `${import.meta.env.BASE_URL}posters/mars.webp`;

/** Opening picture: Mars lit by the real Sun direction for today, with the two ways to start. */
export default function Hero({ shipName, count, canFly, onFly }) {
  const { reduced } = useMotion();
  const load = useCallback(
    () => import('../../scene/views/HeroView.js').then((m) => new m.HeroView({ reduced })),
    [reduced],
  );
  return (
    <section className="hero" aria-labelledby="hero-title">
      <SceneCanvas
        className="hero__scene"
        load={load}
        poster={POSTER}
        label="Mars seen from space, with Valles Marineris across the middle"
      />
      <div className="hero__scrim" aria-hidden="true" />
      <div className="container hero__body">
        <h1 id="hero-title" className="hero__title">
          Plan a crewed mission to Mars. <span>Physics decides.</span>
        </h1>
        <p className="hero__lead">
          Pick a crew, a launch date and a ship. The app works out the orbits, the propellant and
          the radiation from real data. Then you fly it: every ship leaves Earth orbit in the same
          second, and you ride in any of them, all the way down into Jezero Crater.
        </p>
        <div className="hero__actions">
          <Button variant="primary" size="lg" onClick={onFly} disabled={!canFly}>
            Fly the mission
          </Button>
          <a className="btn btn--secondary btn--lg" href="#plan">
            Plan your own
          </a>
        </div>
        <p className="hero__note">
          {canFly
            ? `${count > 1 ? `${count} ships at once, you start in ${shipName}` : `Flying ${shipName}`} · about 3 minutes`
            : 'No ship can fly the current plan yet.'}
        </p>
      </div>
    </section>
  );
}
