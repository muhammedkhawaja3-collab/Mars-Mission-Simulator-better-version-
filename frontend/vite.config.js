/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const pwa = () =>
  VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'posters/mars.webp'],
    // Icons in public/ are generated from public/icon-512x512.svg
    // by `npm run generate-pwa-assets` (see pwa-assets.config.js).
    manifest: {
      name: 'Mars Mission Control',
      short_name: 'Mars Mission',
      description:
        'Plan a crewed mission to Mars with real orbits, rockets and radiation data, then fly it in 3D',
      theme_color: '#0a0c10',
      background_color: '#0a0c10',
      display: 'standalone',
      scope: '/',
      start_url: '/',
      icons: [
        { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
        { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
        { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
        {
          src: 'maskable-icon-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    },
    workbox: {
      globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
      // The 3D maps and models are 60 MB and the music 6 MB: keep them out of the
      // first install, and store each one the first time something uses it.
      globIgnores: ['scene/**', 'audio/**'],
      runtimeCaching: [
        {
          urlPattern: /\/scene\/.+\.(webp|jpg|png|json|bin)$/,
          handler: 'CacheFirst',
          options: { cacheName: 'scene-maps', expiration: { maxEntries: 90 } },
        },
        {
          urlPattern: /\/audio\/.+\.mp3$/,
          handler: 'CacheFirst',
          options: { cacheName: 'music', expiration: { maxEntries: 10 } },
        },
      ],
      // Never serve the SPA shell for API requests.
      navigateFallbackDenylist: [/^\/api\//],
      skipWaiting: true,
      clientsClaim: true,
    },
    devOptions: { enabled: false },
  });

/** The static copy: one icon, and a description that Claude's artifact search reads. */
const staticCopy = {
  name: 'static-copy',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => ({
      html: html.replace(/\s*<link rel="(icon|apple-touch-icon)"[^>]*>/g, ''),
      tags: [
        {
          tag: 'link',
          attrs: { rel: 'icon', href: './pwa-64x64.png', type: 'image/png' },
          injectTo: 'head',
        },
        {
          tag: 'meta',
          attrs: {
            name: 'claude:search',
            content:
              'Mars Mission Control is a crewed Mars mission planner and 3D flight simulator. Pick a crew, launch date and ship, and it works out orbits, delta-v, propellant, launches, cost and radiation from real planet positions. Then fly the mission: leave Earth orbit, cruise, brake at Mars and land at Jezero Crater on real terrain. It also has a rocket builder, a launch-date (porkchop) chart and a ship comparison, in a dark mission-control look with realistic planets.',
          },
          injectTo: 'head',
        },
      ],
    }),
  },
};

// `vite build --mode static` makes a copy that runs from any folder or static host.
export default defineConfig(({ mode }) => ({
  base: mode === 'static' ? './' : '/',
  plugins: [react(), mode === 'static' ? staticCopy : pwa()],
  build: {
    // three.js is one large module that only loads with the 3D scenes.
    chunkSizeWarningLimit: 800,
    // The static copy carries its fonts inside the stylesheet: fewer files to host.
    assetsInlineLimit: mode === 'static' ? (file) => file.endsWith('.woff2') || undefined : 4096,
  },
  server: {
    port: 5173,
    // The optional FastAPI cross-check runs on :8000 in development; the app
    // always calls the relative /api path so production uses the same origin.
    proxy: {
      '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.{test,spec}.{js,jsx}'],
    setupFiles: ['./src/test/setup.js'],
  },
}));
