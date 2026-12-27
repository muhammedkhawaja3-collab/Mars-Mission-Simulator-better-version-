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
import { Textures } from './assets.js';
import { Pipeline } from './post.js';
import { pickTier, TIERS } from './quality.js';

export class Stage {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{tier?: string, onLost?: () => void, onBroken?: () => void, manual?: boolean}} [opts]
   *   onLost: the graphics chip gave up. onBroken: it refused a shader. manual: no loop; call frame() yourself.
   */
  constructor(canvas, { tier, onLost, onBroken, manual = false } = {}) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: manual,
    });
    this.renderer.toneMapping = THREE.NoToneMapping; // post.js does it
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = true;
    this.renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
      console.error(
        'A shader did not build:',
        gl.getProgramInfoLog(program),
        gl.getShaderInfoLog(vertex),
        gl.getShaderInfoLog(fragment),
      );
      this.stop();
      onBroken?.();
    };
    this.tier = pickTier(this.renderer, tier);
    this.textures = new Textures(this.renderer);
    this.pipeline = new Pipeline(this.renderer, this.tier);
    this.manual = manual;
    this.scale = 1; // lowered when frames are slow
    this.time = 0;
    this.slow = 0;
    this.fast = 0;
    this.drops = 0;
    this.limit = 1 / 38; // seconds a frame may take
    this.onContextLost = (e) => {
      e.preventDefault();
      this.stop();
      onLost?.();
    };
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.resize());
    this.observer?.observe(canvas);
    this.onVisibility = () => {
      this.last = null;
    };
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
    return (
      Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, this.tier.pixelRatio) *
      this.scale
    );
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
      const took = this.last === null ? 0 : (now - this.last) / 1000;
      this.last = now;
      if (document.hidden) return;
      this.frame(Math.min(0.1, took)); // after a hitch, carry on instead of jumping ahead
      this.adapt(Math.min(1, took));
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

  /**
   * Trades resolution for smoothness: down after ≈ 0.7 s of slow frames, up after
   * ≈ 6 s of fast ones. If two steps down change nothing, pixels are not the
   * problem (a battery saver holds phones at 30 frames a second), so the sharp
   * picture comes back and that frame rate counts as normal from then on.
   */
  adapt(dt) {
    if (!dt || this.manual) return;
    this.average = this.average ? this.average + (dt - this.average) * 0.1 : dt;
    if (dt > this.limit) {
      this.slow += dt;
      this.fast = 0;
    } else {
      this.fast += dt;
      this.slow = Math.max(0, this.slow - dt * 2);
    }
    if (this.slow > 0.7 && this.scale > 0.45) {
      if (this.drops === 0) this.first = { average: this.average, scale: this.scale };
      if (this.drops === 2 && this.average > this.first.average * 0.9) {
        this.scale = this.first.scale;
        this.limit = this.average * 1.25;
        this.drops = 0;
      } else {
        this.scale = Math.max(0.45, this.scale * 0.84);
        this.drops += 1;
      }
      this.slow = 0;
      this.average = 0;
      this.resize();
    } else if (this.fast > 6) {
      this.fast = 0;
      this.drops = 0;
      if (this.scale < 1) {
        this.scale = Math.min(1, this.scale * 1.1);
        this.resize();
      }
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
    this.textures.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // give the memory back now, not at the next garbage collection
  }
}

export { TIERS };
