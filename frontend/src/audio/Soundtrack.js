/**
 * Plays the music and keeps it on the picture.
 *
 * The flight tells it every frame where the film is. At normal speed the music
 * starts with the scene and follows the film's clock by running a hair faster or
 * slower (at most 1 %), so the drums land when the engines light. After a jump it
 * picks up at the new place. At other speeds nobody can score to picture, so it
 * plays at its own pace and only changes when the scene does.
 */
import { CUES, CUE_OF_PHASE, nextCue } from './cues.js';

const BASE = `${import.meta.env?.BASE_URL ?? './'}audio/`;
/** The music may run this much faster or slower to stay on the picture. */
const NUDGE = 0.01;

export class Soundtrack {
  /**
   * @param {AudioContext} ctx
   * @param {AudioNode} out
   * @param {(file: string) => Promise<ArrayBuffer>} [fetchFile]
   */
  constructor(ctx, out, fetchFile = bytesOf) {
    this.ctx = ctx;
    this.fetchFile = fetchFile;
    this.bus = ctx.createGain();
    this.bus.gain.value = 1;
    this.bus.connect(out);
    this.buffers = new Map();
    /** What plays now: {cue, gain, sources, at, from, speed, next} or null. */
    this.voice = null;
    this.film = null;
    this.failed = false;
  }

  /** Loads one scene; keeps it, the one after it and the planning music, and lets go of the rest. */
  load(cue) {
    if (!this.buffers.has(cue)) {
      const ready = this.fetchFile(BASE + CUES[cue].file)
        .then((bytes) => this.ctx.decodeAudioData(bytes))
        .then((buffer) => {
          this.failed = false;
          return buffer;
        })
        .catch(() => {
          this.buffers.delete(cue); // try again the next time it is wanted
          this.failed = true;
          return null;
        });
      this.buffers.set(cue, ready);
    }
    return this.buffers.get(cue);
  }

  tidy(cue) {
    const keep = [cue, nextCue(cue), this.voice?.cue];
    for (const k of this.buffers.keys()) if (!keep.includes(k)) this.buffers.delete(k);
  }

  /** Where the playing scene is now [s from its start]. */
  position(voice = this.voice) {
    return voice.from + (this.ctx.currentTime - voice.at) * voice.speed;
  }

  /** Starts a scene, `offset` seconds in. Fades in unless it starts at its beginning. */
  start(cue, offset = 0) {
    const { ctx } = this;
    const { seconds, loop, gain } = CUES[cue];
    const voice = { cue, sources: [], gain: ctx.createGain(), at: 0, from: 0, speed: 1, next: 0 };
    voice.gain.connect(this.bus);
    this.voice = voice;
    const asked = ctx.currentTime;
    this.load(cue).then((buffer) => {
      if (this.voice !== voice || !buffer) return;
      const late = ctx.currentTime - asked; // it may take a moment to download
      const start = loop ? (offset + late) % seconds : offset + late;
      if (start > buffer.duration - 0.2) return;
      const now = ctx.currentTime + 0.02;
      voice.at = now;
      voice.from = start;
      voice.ready = true;
      const soft = start > 0.3 ? 0.5 : 0.015;
      voice.gain.gain.setValueAtTime(0, now);
      voice.gain.gain.linearRampToValueAtTime(gain, now + soft);
      this.pass(voice, buffer, now, start);
      voice.next = loop ? now + seconds - start : Infinity;
      this.tidy(cue);
      const after = nextCue(cue);
      if (after) this.load(after);
    });
    return voice;
  }

  /** One time through a scene, echo and all. */
  pass(voice, buffer, when, offset = 0) {
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(voice.gain);
    source.start(when, offset);
    source.onended = () => {
      voice.sources = voice.sources.filter((s) => s !== source);
      source.disconnect();
      if (!voice.sources.length && voice !== this.voice) voice.gain.disconnect();
    };
    voice.sources.push(source);
  }

  /** Fades a scene out, or lets its last chord ring when it had come to its end. */
  release(seconds, voice = this.voice) {
    if (!voice) return;
    if (this.voice === voice) this.voice = null;
    const { currentTime } = this.ctx;
    const g = voice.gain.gain;
    const done =
      voice.ready && !CUES[voice.cue].loop && this.position(voice) >= CUES[voice.cue].seconds - 0.7;
    if (done || !voice.sources.length) return;
    g.cancelScheduledValues?.(currentTime);
    g.setValueAtTime(g.value, currentTime);
    g.linearRampToValueAtTime(0, currentTime + seconds);
    for (const s of voice.sources) s.stop(currentTime + seconds + 0.05);
  }

  /** Lays the next time through a looping scene over the echo of this one. */
  turnOver() {
    const v = this.voice;
    if (!v?.ready || !CUES[v.cue].loop || v.next - this.ctx.currentTime > 2) return;
    const when = v.next;
    v.next += CUES[v.cue].seconds;
    this.load(v.cue).then((buffer) => {
      if (buffer && this.voice === v) this.pass(v, buffer, Math.max(when, this.ctx.currentTime));
    });
  }

  /** The planning music, for screens without a film. Call it again now and then to keep it going. */
  planning(on) {
    this.film = null;
    if (on && this.voice?.cue !== 'home') {
      this.release(2);
      this.start('home');
    } else if (!on && this.voice) this.release(1.2);
    this.turnOver();
  }

  /**
   * Follows the film.
   * @param {{phase: string, into: number, rate: number, playing: boolean, ended?: boolean}} f
   *   `into`: seconds since the phase began, on the film's clock.
   */
  follow({ phase, into, rate, playing, ended = false }) {
    const now = this.ctx.currentTime;
    const cue = CUE_OF_PHASE[phase];
    const was = this.film;
    this.film = { cue, into, now, playing, rate };
    if (!playing) {
      if (!ended && this.voice) this.release(0.5);
      return;
    }
    const resumed = !was?.playing;
    const expected = was && was.cue === cue ? was.into + (now - was.now) * was.rate : null;
    const jumped = expected !== null && Math.abs(into - expected) > 0.9 * Math.max(1, rate);
    const length = CUES[cue].seconds;
    const place = CUES[cue].loop ? into % length : into;
    const late = Math.min(0.4, this.ctx.outputLatency || this.ctx.baseLatency || 0);
    const v = this.voice;
    if (v?.cue !== cue || resumed || (jumped && rate === 1)) {
      const cut = v?.cue === cue || into > 0.6;
      this.release(cut ? 0.5 : 1.8);
      if (place + late < length) this.start(cue, place < 0.3 ? 0 : place + late);
      return;
    }
    this.turnOver();
    if (!v.ready || CUES[cue].loop) return;
    // Stay on the picture: run a little faster or slower than written.
    const ahead = rate === 1 ? this.position() - (into + late) : 0;
    const want = Math.abs(ahead) < 0.03 ? 1 : 1 - Math.max(-NUDGE, Math.min(NUDGE, ahead * 0.06));
    if (Math.abs(want - v.speed) < 0.0008) return;
    v.from = this.position();
    v.at = now;
    v.speed = want;
    for (const s of v.sources) s.playbackRate.setValueAtTime(want, now);
  }
}

const bytesOf = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.arrayBuffer();
};
