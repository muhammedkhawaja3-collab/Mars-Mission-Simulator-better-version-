import { useMissionResults } from '../../state/context.js';
import FleetSection from './FleetSection.jsx';
import TradeoffPanel from './TradeoffPanel.jsx';
import './CompareView.css';

/** Every ship on the same mission, side by side. */
export default function CompareView() {
  const { rockets } = useMissionResults();
  return (
    <div id="compare" className="compare container">
      <FleetSection />
      <TradeoffPanel rockets={rockets} />
    </div>
  );
}
