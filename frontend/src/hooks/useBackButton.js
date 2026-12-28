import { useEffect, useRef } from 'react';

/**
 * Lets the browser's Back button, or the back gesture of a phone, leave the
 * flight, the results or the map instead of the whole page.
 * @param {string} phase Where the app is; 'setup' is the front page.
 * @param {() => void} leave Goes one step back inside the app.
 */
export default function useBackButton(phase, leave) {
  const here = useRef(phase);
  const extra = useRef(false); // is there a step of ours in the browser's history?

  useEffect(() => {
    here.current = phase;
    try {
      if (phase !== 'setup') {
        if (!extra.current) window.history.pushState({ inside: true }, '');
        extra.current = true;
      } else if (extra.current && window.parent === window) {
        // Left with a button of the app: take our step out again. Inside another
        // page (an artifact, a frame) the history is shared, so it stays.
        extra.current = false;
        window.history.back();
      }
    } catch {
      // The page around the app does not allow it: Back then works as it always does.
    }
  }, [phase]);

  useEffect(() => {
    const onPop = () => {
      if (!extra.current) return;
      extra.current = false;
      if (here.current !== 'setup') leave();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [leave]);
}
