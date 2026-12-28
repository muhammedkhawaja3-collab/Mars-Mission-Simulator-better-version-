/**
 * One audio context for the whole app: music and ship sounds, one volume, and a
 * limiter so that nothing can ever be painfully loud. It is made on a click,
 * because browsers keep a page silent until someone touches it.
 */
import { Soundtrack } from './Soundtrack.js';
import { ShipSound } from './ShipSound.js';

/** How loud a slider position is: halfway sounds about half as loud. */
export const loudness = (volume) => (Math.max(0, Math.min(100, volume)) / 100) ** 2;

export class SoundEngine {
  /** @returns {SoundEngine|null} Null where the browser has no audio. */
  static create() {
    const Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Ctx) return null;
    try {
      return new SoundEngine(new Ctx({ latencyHint: 'playback' }));
    } catch {
      return null;
    }
  }

  constructor(ctx) {
    this.ctx = ctx;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -5;
    limiter.knee.value = 5;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.22;
    this.volume = ctx.createGain();
    this.volume.gain.value = 0;
    this.volume.connect(limiter).connect(ctx.destination);
    this.music = new Soundtrack(ctx, this.volume);
    this.ship = null;
    this.busy = 0;
  }

  setVolume(volume) {
    this.volume.gain.setTargetAtTime(loudness(volume), this.ctx.currentTime, 0.05);
  }

  /** Browsers allow this only in answer to a click or a key. */
  wake() {
    if (this.ctx.state !== 'running') this.ctx.resume?.().catch(() => {});
  }

  /** Stops the clock too, so the music goes on where it was. */
  sleep() {
    if (this.ctx.state === 'running') this.ctx.suspend?.().catch(() => {});
  }

  /**
   * One frame of the film.
   * @param {object|null} film See Soundtrack.follow; null: no film on the screen
   * @param {object} [state] From the flight plan @param {object} [view] See ShipSound.update
   * @param {{music: boolean, ship: boolean}} on
   */
  frame(film, state, view, on) {
    if (on.music) this.music.follow(film);
    else if (this.music.voice) this.music.release(0.6);
    if (on.ship) {
      this.ship ??= new ShipSound(this.ctx, this.volume);
      this.ship.update(state, view);
    } else this.ship?.rest();
  }

  /** The film is over or closed. */
  leaveFilm() {
    this.ship?.close();
    this.ship = null;
  }
}
