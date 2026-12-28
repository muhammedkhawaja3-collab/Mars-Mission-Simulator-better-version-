/**
 * The music. One theme in six scenes: five are written to the seconds of the
 * film (docs/SOUND.md), one is for planning. Each file holds its scene and the
 * echo after it, so a loop is simply played again over its own echo.
 */
export const CUES = Object.freeze({
  home: { file: 'home.mp3', seconds: 128, loop: true, gain: 0.8 },
  leave: { file: 'leave.mp3', seconds: 42, gain: 1 },
  cruise: { file: 'cruise.mp3', seconds: 48, loop: true, gain: 1.1 },
  arrive: { file: 'arrive.mp3', seconds: 20, gain: 1 },
  land: { file: 'land.mp3', seconds: 38, gain: 1 },
  mars: { file: 'mars.mp3', seconds: 44, gain: 1 },
});

/** Which scene plays in which part of the flight. */
export const CUE_OF_PHASE = Object.freeze({
  departure: 'leave',
  cruise: 'cruise',
  arrival: 'arrive',
  landing: 'land',
  surface: 'mars',
});

const ORDER = ['leave', 'cruise', 'arrive', 'land', 'mars'];
/** The scene to fetch while this one plays. */
export const nextCue = (cue) => ORDER[ORDER.indexOf(cue) + 1] ?? null;
