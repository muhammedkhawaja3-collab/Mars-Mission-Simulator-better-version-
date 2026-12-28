import { LANDINGS } from '../../model/marsMap.js';

const PHOTO = `${import.meta.env.BASE_URL}scene/mars_color_2048.webp`;
const spot = ({ lat, lon }) => ({
  left: `${((((lon + 180) % 360) / 360) * 100).toFixed(2)}%`,
  top: `${(((90 - lat) / 180) * 100).toFixed(2)}%`,
});

/** The whole planet as one flat picture, for devices without 3D. */
export default function FlatMap({ picked, onPick }) {
  const extra = picked && !LANDINGS.some((l) => l.id === picked.id) ? [picked] : [];
  return (
    <div className="flatmap">
      <div>
        <img
          src={PHOTO}
          alt="Mars laid out flat, 180° west to 180° east"
          width="2048"
          height="1024"
        />
        {[...LANDINGS, ...extra].map((l) => (
          <button
            key={l.id}
            type="button"
            className="map-label"
            data-kind={l.result ? 'landing' : 'place'}
            data-result={l.result}
            data-picked={picked?.id === l.id ? '' : undefined}
            data-side="right"
            style={spot(l)}
            aria-label={l.name}
            onClick={() => onPick(l)}
          >
            <i />
            {picked?.id === l.id && <span>{l.name}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
