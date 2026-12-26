/**
 * Owns the canvas: renderer, post-processing, frame loop and resolution.
 *
 * A "view" (hero, map, hangar, flight) supplies what to draw:
 *   init(stage)          async, loads what it needs
 *   update(dt, time)     moves things; dt in seconds
 *   layers               [{scene, camera}, …] back to front
 *   look                 grade and effects for post.js
 *   resize(w, h, aspect) updates cameras
 *   dispose()
 */
import * as THREE from 'three';
import { Pipeline } from './post.js';
import { pickTier, TIERS } from './quality.js';

export class Stage {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{tier?: string, onLost?: () => void, manual?: boolean}} [opts] manual: no loop; call frame() yourself.
   */
  constructor(canvas, { tier, onLost, manual = false } = {}) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: manual });
    this.renderer.toneMapping = THREE.NoToneMapping; // post.js does it
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = true;
    this.tier = pickTier(this.renderer, tier);
    this.pipeline = new Pipeline(this.renderer, this.tier);
    this.manual = manual;
    this.scale = 1; // lowered when frames are slow
    this.time = 0;
    this.slow = 0;
    this.fast = 0;
    this.onContextLost = (e) => {
      e.preventDefault();
      this.stop();
      onLost?.();
    };
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.resize());
    this.observer?.observe(canvas);
    this.onVisibility = () => { this.last = null; };
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  async setView(view) {
    const token = (this.token = Symbol('view'));
    await view.init(this);
    if (this.token !== token || this.disposed) {
      view.dispose();
      return false;
    }
    this.view?.dispose();
    this.view = view;
    this.resize(true);
    return true;
  }

  get pixelRatio() {
    return Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, this.tier.pixelRatio) * this.scale;
  }

  resize(force = false) {
    const w = Math.max(2, Math.round(this.canvas.clientWidth || this.canvas.width));
    const h = Math.max(2, Math.round(this.canvas.clientHeight || this.canvas.height));
    const pw = Math.max(2, Math.round(w * this.pixelRatio));
    const ph = Math.max(2, Math.round(h * this.pixelRatio));
    if (!force && pw === this.pw && ph === this.ph) return;
    this.pw = pw;
    this.ph = ph;
    this.renderer.setSize(pw, ph, false);
    this.pipeline.setSize(pw, ph);
    this.view?.resize?.(w, h, w / h);
  }

  start() {
    if (this.running || this.disposed) return;
    this.running = true;
    this.last = null;
    const loop = (now) => {
      if (!this.running) return;
      this.id = requestAnimationFrame(loop);
      const dt = this.last === null ? 0 : Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      if (document.hidden) return;
      this.frame(dt);
      this.adapt(dt);
    };
    this.id = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.id);
  }

  frame(dt = 0) {
    if (!this.view || this.disposed) return;
    this.time += dt;
    this.view.update(dt, this.time);
    this.pipeline.render(this.view.layers, { ...this.view.look, time: this.time });
  }

  /** Trades resolution for smoothness: down after ≈ 0.7 s of slow frames, up after ≈ 6 s of fast ones. */
  adapt(dt) {
    if (!dt || this.manual) return;
    if (dt > 1 / 38) { this.slow += dt; this.fast = 0; } else { this.fast += dt; this.slow = Math.max(0, this.slow - dt * 2); }
    if (this.slow > 0.7 && this.scale > 0.45) {
      this.scale = Math.max(0.45, this.scale * 0.84);
      this.slow = 0;
      this.resize();
    } else if (this.fast > 6 && this.scale < 1) {
      this.scale = Math.min(1, this.scale * 1.1);
      this.fast = 0;
      this.resize();
    }
  }

  dispose() {
    this.disposed = true;
    this.stop();
    this.observer?.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.view?.dispose();
    this.pipeline.dispose();
    this.renderer.dispose();
  }
}

export { TIERS };
