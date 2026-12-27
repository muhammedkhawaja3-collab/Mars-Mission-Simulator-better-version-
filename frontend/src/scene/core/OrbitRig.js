/**
 * Drag, pinch, wheel and arrow-key camera around a target, with smooth easing.
 * `up` can be any axis, so the same rig works on the ground and in orbit.
 */
import * as THREE from 'three';

export class OrbitRig {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {HTMLElement} element Receives pointer, wheel and key events.
   */
  constructor(
    camera,
    element,
    {
      azimuth = 0,
      elevation = 0.3,
      distance = 50,
      min = 5,
      max = 500,
      minElevation = -1.5,
      maxElevation = 1.5,
      spin = 0,
      basis,
    } = {},
  ) {
    Object.assign(this, {
      camera,
      element,
      azimuth,
      elevation,
      distance,
      min,
      max,
      minElevation,
      maxElevation,
      spin,
    });
    this.target = new THREE.Vector3();
    /** Two rigs can share one picture: the one that is off ignores the pointer. */
    this.enabled = true;
    /** Columns: right, up, forward reference. */
    this.basis = basis ?? {
      x: new THREE.Vector3(1, 0, 0),
      up: new THREE.Vector3(0, 1, 0),
      z: new THREE.Vector3(0, 0, 1),
    };
    this.want = { azimuth, elevation, distance };
    this.own = 1;
    this.pointers = new Map();
    this.touched = 0;
    this.on = {
      pointerdown: (e) => {
        this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
        element.setPointerCapture?.(e.pointerId);
        this.touched = 6;
      },
      pointermove: (e) => {
        const p = this.pointers.get(e.pointerId);
        if (!p) return;
        const before = this.spread();
        const dx = e.clientX - p[0];
        const dy = e.clientY - p[1];
        this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
        if (this.pointers.size === 1) this.turn(-dx * 0.006, dy * 0.005);
        else if (before) this.zoom(before / Math.max(1, this.spread()));
        this.touched = 6;
      },
      pointerup: (e) => this.pointers.delete(e.pointerId),
      pointercancel: (e) => this.pointers.delete(e.pointerId),
      wheel: (e) => {
        if (!e.ctrlKey && this.wheelNeedsFocus && document.activeElement !== element) return;
        e.preventDefault();
        this.zoom(Math.exp(Math.sign(e.deltaY) * Math.min(0.25, Math.abs(e.deltaY) * 0.0016)));
        this.touched = 6;
      },
      keydown: (e) => {
        const k = {
          ArrowLeft: [0.12, 0],
          ArrowRight: [-0.12, 0],
          ArrowUp: [0, 0.09],
          ArrowDown: [0, -0.09],
        }[e.key];
        if (k) this.turn(...k);
        else if (e.key === '+' || e.key === '=') this.zoom(0.88);
        else if (e.key === '-') this.zoom(1.14);
        else return;
        e.preventDefault();
        this.touched = 6;
      },
    };
    for (const [k, fn] of Object.entries(this.on)) {
      this.on[k] = (e) => (this.enabled || k === 'pointerup' || k === 'pointercancel') && fn(e);
      element.addEventListener(k, this.on[k], k === 'wheel' ? { passive: false } : undefined);
    }
  }

  spread() {
    const p = [...this.pointers.values()];
    return p.length < 2 ? 0 : Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]);
  }

  turn(da, de) {
    this.want.azimuth += da;
    this.want.elevation = THREE.MathUtils.clamp(
      this.want.elevation + de,
      this.minElevation,
      this.maxElevation,
    );
  }

  zoom(k) {
    this.want.distance = THREE.MathUtils.clamp(this.want.distance * k, this.min, this.max);
  }

  /**
   * For a picture that keeps itself framed: takes the distance that fits, and
   * keeps someone's own zoom on top of it. `null` forgets that zoom.
   */
  fit(d) {
    if (d === null) {
      this.own = 1;
      this.fitted = undefined;
      return;
    }
    if (this.fitted) this.own *= this.want.distance / this.fitted;
    this.fitted = THREE.MathUtils.clamp(d * this.own, this.min, this.max);
    this.want.distance = this.fitted;
  }

  setDistance(d) {
    this.want.distance = this.distance = THREE.MathUtils.clamp(d, this.min, this.max);
  }

  /** Is the person steering right now (or did they a moment ago)? */
  get active() {
    return this.touched > 0;
  }

  update(dt) {
    this.touched = Math.max(0, this.touched - dt);
    if (this.spin && !this.active) this.want.azimuth += this.spin * dt;
    const k = dt ? 1 - Math.exp(-dt * 9) : 1;
    this.azimuth += (this.want.azimuth - this.azimuth) * k;
    this.elevation += (this.want.elevation - this.elevation) * k;
    this.distance += (this.want.distance - this.distance) * k;
    this.apply();
  }

  apply() {
    const { x, up, z } = this.basis;
    const ce = Math.cos(this.elevation);
    const offset = new THREE.Vector3()
      .addScaledVector(z, Math.cos(this.azimuth) * ce)
      .addScaledVector(x, Math.sin(this.azimuth) * ce)
      .addScaledVector(up, Math.sin(this.elevation))
      .multiplyScalar(this.distance);
    this.camera.up.copy(up);
    this.camera.position.copy(this.target).add(offset);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }

  dispose() {
    for (const [k, fn] of Object.entries(this.on)) this.element.removeEventListener(k, fn);
  }
}
