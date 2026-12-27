import { actions } from '../../state/missionReducer.js';
import { useMissionDispatch, useMissionState } from '../../state/context.js';
import { Tabs, TabPanel } from '../ui/Tabs.jsx';
import Boundary from '../ui/Boundary.jsx';
import RouteView from './RouteView.jsx';
import LaunchDates from './LaunchDates.jsx';
import ShipView from './ShipView.jsx';
import './StagePanel.css';

const TABS = [
  { id: 'route', label: 'Route' },
  { id: 'dates', label: 'Launch dates' },
  { id: 'ship', label: 'Ship' },
];

/** The big picture: the path to Mars, which dates work, or the ship itself. */
export default function StagePanel({ ships, ship, onPick }) {
  const { config, ui } = useMissionState();
  const dispatch = useMissionDispatch();
  return (
    <div className="stage-panel panel">
      <Tabs
        label="Picture"
        idPrefix="stage"
        tabs={TABS}
        value={ui.stageTab}
        onChange={(t) => dispatch(actions.setStageTab(t))}
      />
      <TabPanel idPrefix="stage" id={ui.stageTab} className="stage-panel__body">
        <Boundary key={ui.stageTab}>
          {ui.stageTab === 'route' && <RouteView ships={ships} ship={ship} onPick={onPick} />}
          {ui.stageTab === 'dates' && (
            <LaunchDates
              config={config}
              ships={ships}
              ship={ship}
              onChoose={(...dates) => dispatch(actions.pickDates(...dates))}
            />
          )}
          {ui.stageTab === 'ship' && (
            <ShipView
              ship={ship}
              paused={ui.builderOpen}
              onBuild={() => dispatch(actions.openBuilder())}
            />
          )}
        </Boundary>
      </TabPanel>
    </div>
  );
}
