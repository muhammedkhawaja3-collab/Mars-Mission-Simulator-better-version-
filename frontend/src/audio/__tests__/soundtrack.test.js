import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CUES, CUE_OF_PHASE, nextCue } from '../cues.js';
import { Soundtrack } from '../Soundtrack.js';
import { loudness } from '../engine.js';
import { PHASES } from '../../flight/plan.js';

/** Just enough of the Web Audio API to see what would be heard, with a clock the test turns. */
function fakeAudio() {
  const param = (value) => {
    const p = { value, calls: [] };
    for (const f of ['setValueAtTime', 'linearRampToValueAtTime', 'setTargetAtTime'])
      p[f] = (v, t) => {
        p.value = v;
        p.calls.push([f, v, t]);
      };
    p.cancelScheduledValues = () => {};
    return p;
  };
  const ctx = {
    currentTime: 0,
    outputLatency: 0,
    played: [],
    createGain: () => ({ gain: param(1), connect: (to) => to, disconnect() {} }),
    createBufferSource: () => {
      const s = { playbackRate: param(1), connect: () => {}, disconnect() {} };
      s.start = (when, offset) => {
        Object.assign(s, { when, offset });
        ctx.played.push(s);
      };
      s.stop = (when) => {
        s.stopped = when;
      };
      return s;
    },
    decodeAudioData: async (name) => ({ name, duration: CUES[name].seconds + 6 }),
  };
  return ctx;
}
const player = (ctx) =>
  new Soundtrack(
    ctx,
    {},
    async (url) => Object.keys(CUES).find((k) => url.endsWith(CUES[k].file)), // the "file" is its name
  );
const settle = () => new Promise((r) => setTimeout(r));

describe('the score and the film', () => {
  it('has a scene for every phase, as long as the phase is, and a file for every scene', () => {
    for (const p of PHASES) {
      const cue = CUES[CUE_OF_PHASE[p.id]];
      if (cue.loop) expect(cue.seconds).toBeGreaterThanOrEqual(p.seconds);
      else expect(cue.seconds).toBe(p.seconds);
    }
    for (const { file } of Object.values(CUES)) {
      expect(existsSync(`public/audio/${file}`)).toBe(true);
      expect(statSync(`public/audio/${file}`).size).toBeLessThan(2e6);
    }
    expect(nextCue('leave')).toBe('cruise');
    expect(nextCue('mars')).toBeNull();
    expect(nextCue('home')).toBe('leave');
  });
  it('turns the slider into loudness', () => {
    expect(loudness(0)).toBe(0);
    expect(loudness(100)).toBe(1);
    expect(loudness(50)).toBeCloseTo(0.25);
    expect(loudness(400)).toBe(1);
  });
});

describe('following the film', () => {
  const film = (over) => ({ phase: 'departure', into: 0, rate: 1, playing: true, ...over });

  it('starts with the scene and loads the next one', async () => {
    const ctx = fakeAudio();
    const m = player(ctx);
    m.follow(film());
    await settle();
    expect(ctx.played.map((s) => [s.buffer.name, s.offset])).toEqual([['leave', 0]]);
    expect([...m.buffers.keys()]).toEqual(['leave', 'cruise']);
  });

  it('picks up in the middle after a jump, and fades the old place out', async () => {
    const ctx = fakeAudio();
    const m = player(ctx);
    m.follow(film());
    await settle();
    ctx.currentTime = 2;
    m.follow(film({ into: 2 }));
    expect(ctx.played).toHaveLength(1);
    ctx.currentTime = 2.05;
    m.follow(film({ into: 20 }));
    await settle();
    expect(ctx.played).toHaveLength(2);
    expect(ctx.played[1].offset).toBeCloseTo(20, 1);
    expect(ctx.played[0].stopped).toBeGreaterThan(2);
  });

  it('lets a finished scene ring over the start of the next one', async () => {
    const ctx = fakeAudio();
    const m = player(ctx);
    m.follow(film());
    await settle();
    ctx.currentTime = 42;
    m.film = { cue: 'leave', into: 41.98, now: 41.98, playing: true, rate: 1 };
    m.follow(film({ phase: 'cruise', into: 0.01 }));
    await settle();
    expect(ctx.played.map((s) => s.buffer.name)).toEqual(['leave', 'cruise']);
    expect(ctx.played[0].stopped).toBeUndefined();
    expect(ctx.played[1].offset).toBe(0);
  });

  it('cuts the cruise short when Mars comes early', async () => {
    const ctx = fakeAudio();
    const m = player(ctx);
    m.follow(film({ phase: 'cruise' }));
    await settle();
    ctx.currentTime = 34.7;
    m.film = { cue: 'cruise', into: 34.7, now: 34.7, playing: true, rate: 1 };
    m.follow(film({ phase: 'arrival', into: 0.02 }));
    await settle();
    expect(ctx.played[0].stopped).toBeCloseTo(34.7 + 1.85, 1);
    expect(ctx.played[1].buffer.name).toBe('arrive');
  });

  it('stops with the film and starts again at the same place', async () => {
    const ctx = fakeAudio();
    const m = player(ctx);
    m.follow(film());
    await settle();
    ctx.currentTime = 5;
    m.follow(film({ into: 5, playing: false }));
    expect(m.voice).toBeNull();
    ctx.currentTime = 60;
    m.follow(film({ into: 5 }));
    await settle();
    expect(ctx.played[1].offset).toBeCloseTo(5, 1);
  });

  it('lets the last chord ring when the film ends', async () => {
    const ctx = fakeAudio();
    const m = player(ctx);
    m.follow(film({ phase: 'surface' }));
    await settle();
    ctx.currentTime = 44;
    m.follow(film({ phase: 'surface', into: 44, playing: false, ended: true }));
    expect(ctx.played[0].stopped).toBeUndefined();
  });

  it('runs a hair slower or faster to stay on the picture, but not at other speeds', async () => {
    const ctx = fakeAudio();
    const m = player(ctx);
    m.follow(film());
    await settle();
    for (let t = 0.1; t <= 6; t += 0.1) {
      ctx.currentTime = t;
      m.follow(film({ into: t * 0.97 })); // the picture runs 3 % slow
    }
    const { speed } = m.voice;
    expect(speed).toBeLessThan(1);
    expect(speed).toBeGreaterThanOrEqual(0.99);
    m.follow(film({ into: 6 * 0.97, rate: 2 }));
    expect(m.voice.speed).toBe(1);
  });

  it('repeats the planning music over its own echo', async () => {
    const ctx = fakeAudio();
    const m = player(ctx);
    m.planning(true);
    await settle();
    expect(ctx.played).toHaveLength(1);
    ctx.currentTime = 127;
    m.planning(true);
    await settle();
    expect(ctx.played).toHaveLength(2);
    expect(ctx.played[1].when - ctx.played[0].when).toBeCloseTo(128, 6);
    m.planning(false);
    expect(m.voice).toBeNull();
    expect(ctx.played[1].stopped).toBeDefined();
  });

  it('stays quiet when a file does not load, and tries again', async () => {
    const ctx = fakeAudio();
    const m = new Soundtrack(ctx, {}, async () => {
      throw new Error('offline');
    });
    m.follow(film());
    await settle();
    expect(m.failed).toBe(true);
    expect(ctx.played).toHaveLength(0);
    expect(m.buffers.has('leave')).toBe(false);
  });
});
