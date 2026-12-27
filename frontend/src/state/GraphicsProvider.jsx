import { useCallback, useMemo, useState } from 'react';
import { GraphicsContext } from './context.js';

const KEY = 'mars-graphics';
const CHOICES = ['auto', 'low', 'medium', 'high', 'off'];

const read = () => {
  try {
    const v = window.localStorage.getItem(KEY);
    return CHOICES.includes(v) ? v : 'auto';
  } catch {
    return 'auto';
  }
};

/** Graphics quality: picked automatically, or fixed by the viewer ('off' shows pictures and the 2D replay). */
export default function GraphicsProvider({ children }) {
  const [quality, set] = useState(read);
  const setQuality = useCallback((v) => {
    if (!CHOICES.includes(v)) return;
    set(v);
    try {
      window.localStorage.setItem(KEY, v);
    } catch {
      /* private window: the choice lasts until the tab closes */
    }
  }, []);
  const value = useMemo(() => ({ quality, setQuality }), [quality, setQuality]);
  return <GraphicsContext.Provider value={value}>{children}</GraphicsContext.Provider>;
}
