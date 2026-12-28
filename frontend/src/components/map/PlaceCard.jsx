import {
  KINDS,
  LANDINGS,
  coordinates,
  distanceKm,
  heightText,
  kmText,
} from '../../model/marsMap.js';

const RESULT = {
  crew: ['Your landing site', 'accent'],
  worked: ['Landed and worked', 'good'],
  silent: ['Reached the ground, then silence', 'warn'],
  lost: ['Lost', 'bad'],
};
const CREW = LANDINGS.find((l) => l.result === 'crew');

/** What is known about the place that was picked. */
export default function PlaceCard({ place, height, onGo }) {
  const away = distanceKm(place, CREW);
  const landing = Boolean(place.result);
  return (
    <article className="place" aria-live="polite">
      <header>
        <h2>{place.name}</h2>
        <p className="place__kind" data-tone={landing ? RESULT[place.result][1] : undefined}>
          {landing ? RESULT[place.result][0] : (KINDS[place.code] ?? 'Point on the map')}
        </p>
      </header>
      {place.text && <p>{place.text}</p>}
      <dl>
        {landing && place.result !== 'crew' && (
          <>
            <div>
              <dt>{place.result === 'lost' ? 'Arrived' : 'Landed'}</dt>
              <dd>{place.when}</dd>
            </div>
            <div>
              <dt>By</dt>
              <dd>{place.by}</dd>
            </div>
          </>
        )}
        <div>
          <dt>Position</dt>
          <dd>
            {place.about && 'about '}
            {coordinates(place)}
          </dd>
        </div>
        {height !== null && !place.about && (
          <div>
            <dt>Height of the ground</dt>
            <dd>{heightText(height)}</dd>
          </div>
        )}
        {place.km > 0 && (
          <div>
            <dt>Size</dt>
            <dd>{kmText(place.km)}</dd>
          </div>
        )}
        {away > 0.05 && (
          <div>
            <dt>From your crew</dt>
            <dd>{kmText(away)}</dd>
          </div>
        )}
        {place.origin && place.origin !== 'Classical albedo feature name' && (
          <div className="place__origin">
            <dt>Named after</dt>
            <dd>{place.origin.replace(/^Named for (the )?/i, '')}</dd>
          </div>
        )}
      </dl>
      <button type="button" className="btn btn--secondary btn--sm" onClick={() => onGo(place)}>
        Fly there
      </button>
    </article>
  );
}
