import { useMemo, useState } from 'react';
import {
  ENGINE_CATALOG,
  TANK_OPTIONS,
  SHIELD_OPTIONS,
  HAB_OPTIONS,
  PLAYER_COLORS,
  DEFAULT_BUILD,
} from '../../model/catalog.js';
import { computePlayerStats } from '../../model/fleet.js';
import { fmtThrust } from '../../model/format.js';
import { actions } from '../../state/missionReducer.js';
import { useMissionDispatch, useMissionState } from '../../state/context.js';
import Dialog from '../ui/Dialog.jsx';
import Button from '../ui/Button.jsx';
import { Tabs, TabPanel } from '../ui/Tabs.jsx';
import PartPicker from './PartPicker.jsx';
import BuilderPreview from './BuilderPreview.jsx';
import SceneCanvas from '../scene/SceneCanvas.jsx';
import { useHangar } from '../scene/useHangar.js';
import '../ui/Field.css';
import './RocketBuilder.css';

const SECTIONS = [
  { id: 'engine', label: 'Engine' },
  { id: 'tank', label: 'Tank' },
  { id: 'shield', label: 'Shielding' },
  { id: 'hab', label: 'Habitat' },
];

const ENGINE_OPTIONS = ENGINE_CATALOG.map((e) => ({
  id: e.id,
  name: e.name,
  meta: `${e.family} · Isp ${e.isp} s · ${fmtThrust(e.thrust)} · TRL ${e.trl}`,
  desc: e.desc,
  warning: e.electric ? 'Low thrust: this crewed mission will not be feasible.' : undefined,
}));
const TANK_PICK = TANK_OPTIONS.map((t) => ({
  id: t.id,
  name: t.name,
  meta: `${(t.capacity / 1000).toFixed(0)} t propellant · ${(t.structMass / 1000).toFixed(0)} t structure`,
  desc: t.desc,
}));
const SHIELD_PICK = SHIELD_OPTIONS.map((s) => ({
  id: s.id,
  name: s.name,
  meta: `${(s.mass / 1000).toFixed(1)} t · dose × ${s.factor.toFixed(2)} (−${Math.round((1 - s.factor) * 100)}%)`,
  desc: s.desc,
}));
const HAB_PICK = HAB_OPTIONS.map((h) => ({
  id: h.id,
  name: h.name,
  meta: `${(h.dryMass / 1000).toFixed(0)} t dry mass`,
  desc: h.desc,
}));

/** The rocket in the hangar, rebuilt as parts are picked. */
function LiveModel({ draft, config }) {
  const rocket = useMemo(
    () => computePlayerStats({ ...draft, engine: draft.engine ?? 'rl10b2' }, config),
    [draft, config],
  );
  const { load, onView } = useHangar(rocket);
  return (
    <SceneCanvas
      className="builder__model"
      load={load}
      onView={onView}
      interactive
      label="Your rocket in the hangar. Drag or use the arrow keys to turn it."
    />
  );
}

/** Body of the builder; mounted only while the dialog is open so the draft resets each time. */
function BuilderForm({ onClose }) {
  const { config } = useMissionState();
  const dispatch = useMissionDispatch();
  const [draft, setDraft] = useState(() => ({ ...(config.customRocket ?? DEFAULT_BUILD) }));
  const [section, setSection] = useState('engine');
  const stats = useMemo(() => computePlayerStats(draft, config), [draft, config]);
  const set = (key) => (value) => setDraft((d) => ({ ...d, [key]: value }));

  return (
    <form
      className="builder"
      onSubmit={(e) => {
        e.preventDefault();
        if (draft.engine) dispatch(actions.saveCustomRocket(draft));
      }}
    >
      <LiveModel draft={draft} config={config} />
      <div className="builder__identity">
        <div className="field">
          <label className="field__label" htmlFor="rocket-name">
            Rocket name
          </label>
          <input
            id="rocket-name"
            className="input"
            type="text"
            maxLength={14}
            value={draft.name}
            placeholder="MY ROCKET"
            autoComplete="off"
            data-autofocus
            onChange={(e) => set('name')(e.target.value.toUpperCase())}
          />
        </div>
        <fieldset className="builder__colors">
          <legend className="field__label">Colour</legend>
          <div className="builder__swatches">
            {PLAYER_COLORS.map((c) => (
              <label key={c.value} className="builder__swatch" style={{ '--swatch': c.value }}>
                <input
                  type="radio"
                  name="rocket-color"
                  value={c.value}
                  checked={draft.color === c.value}
                  onChange={() => set('color')(c.value)}
                  className="visually-hidden"
                />
                <span className="visually-hidden">{c.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="builder__layout">
        <div className="builder__parts">
          <Tabs
            label="Rocket components"
            idPrefix="builder"
            tabs={SECTIONS.map((s) => ({
              id: s.id,
              label: s.id === 'engine' && !draft.engine ? `${s.label} (required)` : s.label,
            }))}
            value={section}
            onChange={setSection}
          />
          <TabPanel idPrefix="builder" id={section}>
            {section === 'engine' && (
              <PartPicker
                legend="Engine"
                name="engine"
                value={draft.engine}
                onChange={set('engine')}
                options={ENGINE_OPTIONS}
                intro="Isp is how much push you get from each kilogram of propellant. Higher is better, but the best engines are heavier or untested. Electric engines are the most efficient and far too weak for this trip."
              />
            )}
            {section === 'tank' && (
              <PartPicker
                legend="Propellant tank"
                name="tank"
                value={draft.tank}
                onChange={set('tank')}
                options={TANK_PICK}
              />
            )}
            {section === 'shield' && (
              <PartPicker
                legend="Radiation shielding"
                name="shield"
                value={draft.shield}
                onChange={set('shield')}
                options={SHIELD_PICK}
                intro="Cosmic rays give the crew 1.84 mSv a day on the way (measured by Curiosity). NASA’s limit for a whole career is 600 mSv. How much each shield helps is an estimate."
              />
            )}
            {section === 'hab' && (
              <PartPicker
                legend="Habitat"
                name="hab"
                value={draft.hab}
                onChange={set('hab')}
                options={HAB_PICK}
                intro="A bigger home is nicer to live in and needs more propellant to move."
              />
            )}
          </TabPanel>
        </div>
        <BuilderPreview stats={stats} />
      </div>

      {!draft.engine && (
        <p className="builder__notice" id="builder-engine-required">
          Pick an engine first.
        </p>
      )}
      <div className="builder__actions">
        <Button
          type="submit"
          variant="primary"
          disabled={!draft.engine}
          aria-describedby={!draft.engine ? 'builder-engine-required' : undefined}
        >
          Use this rocket
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Rocket builder modal dialog. */
export default function RocketBuilder() {
  const { ui } = useMissionState();
  const dispatch = useMissionDispatch();
  const close = () => dispatch(actions.closeBuilder());
  return (
    <Dialog
      open={ui.builderOpen}
      onClose={close}
      title="Build your rocket"
      description="Pick real engines and parts. Your rocket flies the same mission as the others, by the same rules, and it can fail."
      className="builder-dialog"
    >
      <BuilderForm onClose={close} />
    </Dialog>
  );
}
