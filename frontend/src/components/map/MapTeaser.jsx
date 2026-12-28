import Button from '../ui/Button.jsx';
import './MapTeaser.css';

const PICTURE = `${import.meta.env.BASE_URL}posters/map.webp`;

/** The way from the planning page to the map. */
export default function MapTeaser({ onOpen }) {
  return (
    <section className="teaser container" aria-labelledby="teaser-title">
      <img
        src={PICTURE}
        alt="Jezero Crater from above, coloured by height: a blue floor, and a river valley that cuts through the brown rim"
        width="1200"
        height="560"
        loading="lazy"
        decoding="async"
      />
      <div>
        <h2 id="teaser-title">Map of Mars</h2>
        <p>
          Every landing since 1971, all the official names, and heights measured by laser from
          orbit. Zoom from the whole planet down to the ground where your crew comes down.
        </p>
        <Button size="lg" onClick={onOpen}>
          Open the map
        </Button>
      </div>
    </section>
  );
}
