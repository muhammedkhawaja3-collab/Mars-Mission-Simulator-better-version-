import SceneCanvas from '../scene/SceneCanvas.jsx';
import { useHangar } from '../scene/useHangar.js';
import Button from '../ui/Button.jsx';

const NOTES = {
  chemical:
    'Our own design around RL10-class engines. The tank lengths follow from the propellant mass and its density.',
  nuclear:
    'Our own design. Liquid hydrogen is so light that the tanks are huge, and a long truss keeps the crew away from the reactors.',
  starship:
    'A generic methane-fuelled steel ship drawn for this app. It is not a copy of SpaceX’s Starship.',
  player: 'Your parts, drawn to scale: engines, tank, shielding and habitat.',
};

/** The ship at full size in the hangar. */
export default function ShipView({ ship, paused, onBuild }) {
  const { load, onView } = useHangar(ship);
  return (
    <>
      <SceneCanvas
        className="stage-panel__scene"
        load={load}
        onView={onView}
        interactive
        paused={paused}
        label={`${ship.label} in the hangar. Drag or use the arrow keys to turn it, plus and minus to zoom.`}
        fallback={<p className="scene__note">Turn 3D graphics on to see the ship.</p>}
      />
      <div className="stage-panel__foot">
        <p style={{ flex: '1 1 260px' }}>{NOTES[ship.key]}</p>
        <Button size="sm" onClick={onBuild}>
          {ship.key === 'player' ? 'Change parts' : 'Build your own'}
        </Button>
      </div>
    </>
  );
}
