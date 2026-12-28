/**
 * What the crew hears. Space carries no sound, so nothing outside the ship makes
 * any: fans and pumps hum in the cabin, and the engines, the attitude thrusters
 * and the air during entry come through the metal as low rumble and knocks. On
 * Mars there is air at last, thin and cold: a low, muffled wind, like the one the
 * microphones of the Perseverance rover recorded.
 *
 * All of it is made from filtered noise in the browser, with no files, and it is
 * off until someone turns it on.
 */
const rand = (a, b) => a + Math.random() * (b - a);

export class ShipSound {
  /** Call from a click: browsers keep a page silent until someone touches it. */
  constructor() {
    const ctx = new (window.AudioContext ?? window.webkitAudioContext)();
    this.ctx = ctx;
    /** Turned on by the viewer? */
    this.enabled = false;
    // A limiter at the end, so nothing can ever be painfully loud.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 5;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.22;
    const volume = ctx.createGain();
    volume.gain.value = 1.6;
    volume.connect(limiter).connect(ctx.destination);
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    // From outside you hear the ship as if with a hand on its hull; from the window, the cabin.
    this.hull = ctx.createBiquadFilter();
    this.hull.type = 'lowpass';
    this.hull.frequency.value = 900;
    this.hull.Q.value = 0.4;
    this.hull.connect(this.bus);
    this.bus.connect(volume);
    this.noise = brownNoise(ctx, 6);
    const layer = (stages, to = this.hull) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      let node = src;
      const filters = stages.map(([type, hz, q]) => {
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = hz;
        f.Q.value = q;
        node.connect(f);
        node = f;
        return f;
      });
      node.connect(gain).connect(to);
      src.start(0, rand(0, 5));
      return { gain: gain.gain, filters, src };
    };
    this.layers = {
      engine: layer([['lowpass', 90, 0.8]]),
      crackle: layer([['bandpass', 240, 0.6]]),
      roar: layer([['bandpass', 420, 0.45]]),
      fans: layer([
        ['highpass', 140, 0.4],
        ['lowpass', 750, 0.4],
      ]),
      wind: layer(
        [
          ['highpass', 45, 0.4],
          ['lowpass', 190, 0.5],
        ],
        this.bus,
      ),
      gust: layer([['bandpass', 330, 1.1]], this.bus),
    };
    // Pumps and power: a mains-like hum that is more felt than heard.
    this.hum = ctx.createGain();
    this.hum.gain.value = 0;
    this.hum.connect(this.hull);
    this.tones = [
      [58, 0.5],
      [116.5, 0.24],
      [174.4, 0.1],
      [399, 0.018],
    ].map(([hz, level]) => {
      const o = ctx.createOscillator();
      o.frequency.value = hz;
      const g = ctx.createGain();
      g.gain.value = level;
      o.connect(g).connect(this.hum);
      o.start();
      return o;
    });
    this.last = -1;
    this.breeze = 0.4;
    this.was = {};
  }

  async on() {
    this.enabled = true;
    await this.ctx.resume();
  }

  off() {
    this.enabled = false;
    this.ease(this.bus.gain, 0, 0.08);
    this.was = {};
  }

  ease(param, value, seconds) {
    param.setTargetAtTime(value, this.ctx.currentTime, seconds);
  }

  /** A dull knock through the structure: a thruster firing, engines starting, legs on the ground. */
  thud(level, hz = 62, seconds = 0.35) {
    const { ctx } = this;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(hz, t);
    o.frequency.exponentialRampToValueAtTime(hz * 0.5, t + seconds);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    o.connect(g).connect(this.hull);
    o.start(t);
    o.stop(t + seconds + 0.05);
    o.onended = () => g.disconnect();
  }

  /**
   * @param {object} s State from the flight plan
   * @param {{throttle: number, playing: boolean, inside: boolean, far: boolean, jets: boolean}} view
   */
  update(s, view) {
    const { ctx, layers } = this;
    if (!this.enabled || ctx.currentTime - this.last < 0.07) return;
    const dt = Math.min(0.5, ctx.currentTime - this.last);
    this.last = ctx.currentTime;
    const { engine, crackle, roar, fans, wind, gust } = layers;
    const outside = s.phase === 'surface' || (s.phase === 'landing' && s.landed);
    const airy = s.phase === 'landing' && !s.landed;
    // Push of the air: dynamic pressure on the way down, braking load in the aerobraking pass.
    const air = airy
      ? Math.min(1, Math.sqrt((s.pressure ?? 0) / 4200))
      : s.aerobraking
        ? Math.min(1, 0.35 + (s.load ?? 0) * 0.3)
        : 0;
    const t = view.throttle;
    const flutter = 1 + 0.22 * (Math.random() - 0.5);
    this.ease(this.bus.gain, view.playing ? (view.far ? 0.5 : 1) : 0, view.playing ? 0.25 : 0.12);
    this.ease(this.hull.frequency, view.inside ? 4200 : 820, 0.25);
    this.ease(engine.gain, t * 0.17 * flutter, 0.09);
    this.ease(engine.filters[0].frequency, 62 + t * (airy ? 120 : 62), 0.2);
    this.ease(crackle.gain, t * (airy ? 0.15 : 0.05) * flutter, 0.07);
    this.ease(roar.gain, air * 0.24 * (1 + 0.3 * (Math.random() - 0.5)), 0.08);
    this.ease(roar.filters[0].frequency, 150 + air * 480, 0.3);
    this.ease(fans.gain, outside ? 0 : view.inside ? 0.03 : 0.011, 0.8);
    this.ease(this.hum.gain, outside ? 0 : view.inside ? 0.011 : 0.0045, 0.8);
    // Gusts wander: calmer after sunset, as on Mars.
    const calm = s.phase === 'surface' ? 1 - 0.55 * Math.min(1, Math.max(0, (s.u - 0.5) / 0.3)) : 1;
    this.breeze += (rand(0, 1) - this.breeze) * Math.min(1, dt * 0.9) * 1.4;
    const b = Math.max(0.05, Math.min(1, this.breeze)) * calm;
    this.ease(wind.gain, outside ? 0.034 + 0.05 * b : 0, 0.7);
    this.ease(gust.gain, outside ? 0.002 + 0.013 * b * b : 0, 0.9);
    this.ease(gust.filters[0].frequency, 230 + 190 * b, 0.9);
    if (view.playing) {
      if (t > 0.25 && !(this.was.throttle > 0.25)) this.thud(0.26, 58, 0.7);
      if (view.jets && !this.was.jets) this.thud(0.05, 82, 0.22);
      if (s.landed && this.was.phase === 'landing' && !this.was.landed) this.thud(0.32, 50, 0.6);
    }
    this.was = { throttle: t, jets: view.jets, landed: s.landed, phase: s.phase };
  }

  close() {
    this.ctx.close().catch(() => {});
  }
}

/** Noise that is louder the lower it goes, as rumble is, with no click where it repeats. */
function brownNoise(ctx, seconds) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    last = last * 0.985 + (Math.random() * 2 - 1) * 0.12;
    d[i] = last * 1.7;
  }
  const join = Math.min(8000, n >> 2);
  for (let i = 0; i < join; i++) {
    const k = (i / join) * (Math.PI / 2);
    d[i] = d[i] * Math.sin(k) + d[n - join + i] * Math.cos(k);
  }
  const out = ctx.createBuffer(1, n - join, ctx.sampleRate);
  out.getChannelData(0).set(d.subarray(0, n - join));
  return out;
}
