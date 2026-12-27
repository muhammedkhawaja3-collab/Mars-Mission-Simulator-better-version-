/**
 * `vite build --mode static` makes a copy that runs from any folder. It has no
 * server behind it and no service worker, so it skips the features that need them.
 */
export const STATIC_COPY = import.meta.env.MODE === 'static';
