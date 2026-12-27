/**
 * Sound for the flight, made from filtered noise in the browser (no files).
 * Space is silent: this is what the crew would hear through the ship itself.
 */
export class FlightSound {
  constructor() {
    const Ctx = window.AudioContext ?? window.webkitAudioContext;
    this.ctx = new Ctx();
    const { ctx } = this;
    const n = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      last = last * 0.985 + (Math.random() * 2 - 1) * 0.12; // brown-ish noise
      d[i] = last * 1.7;
    }
    for (let i = 0; i < 4000; i++) d[i] = (d[i] * i + d[n - 4000 + i] * (4000 - i)) / 4000; // hide the loop point
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);
    const layer = (type, frequency, q) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.master);
      src.start(0, Math.random() * 2);
      return { f, g };
    };
    this.engine = layer('lowpass', 120, 0.7);
    this.roar = layer('bandpass', 700, 0.5);
    this.wind = layer('bandpass', 260, 0.8);
    this.hum = ctx.createGain();
    this.hum.gain.value = 0;
    this.hum.connect(this.master);
    for (const [hz, level] of [
      [58, 0.5],
      [116.6, 0.22],
      [174, 0.1],
    ]) {
      const o = ctx.createOscillator();
      o.frequency.value = hz;
      const g = ctx.createGain();
      g.gain.value = level;
      o.connect(g).connect(this.hum);
      o.start();
    }
  }

  async on() {
    await this.ctx.resume();
    this.ease(this.master.gain, 0.55, 0.5);
  }

  off() {
    this.ease(this.master.gain, 0, 0.15);
  }

  ease(param, value, seconds) {
    param.setTargetAtTime(value, this.ctx.currentTime, seconds);
  }

  /** @param {object} s State from the flight plan @param {{throttle:number, playing:boolean}} view */
  update(s, view) {
    const live = view.playing ? 1 : 0;
    const surface = s.phase === 'landing' || s.phase === 'surface';
    const air =
      s.phase === 'landing'
        ? Math.min(1, Math.sqrt((s.pressure ?? 0) / 4200))
        : s.aerobraking
          ? 0.8
          : 0;
    this.ease(this.engine.g.gain, live * view.throttle * 1.6, 0.12);
    this.ease(this.engine.f.frequency, 90 + view.throttle * (surface ? 260 : 120), 0.2);
    this.ease(this.roar.g.gain, live * air * 0.9, 0.3);
    this.ease(this.roar.f.frequency, 300 + air * 700, 0.4);
    const gust =
      0.5 + 0.5 * Math.sin(this.ctx.currentTime * 0.6) * Math.sin(this.ctx.currentTime * 0.23);
    this.ease(this.wind.g.gain, live * (s.phase === 'surface' ? 0.1 + 0.12 * gust : 0), 0.6);
    this.ease(this.hum.gain, live * (s.phase === 'surface' ? 0 : 0.028), 0.6);
  }

  close() {
    this.ctx.close().catch(() => {});
  }
}
