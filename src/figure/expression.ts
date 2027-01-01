import { NEUTRAL_FACE, type Face } from '../signs/face';

export interface Expression extends Face {
  blink: number;
  /** Head turn and tilt, and the slow lift of the chest when breathing, in radians. */
  yaw: number;
  pitch: number;
  breath: number;
}

/** How quickly the face follows, as the time in which two thirds of a change happen. */
const FOLLOW_MS = 110;
const SHAKE = { radians: 0.2, perSecond: 1.6 };
const NOD = { radians: 0.16, perSecond: 1.8 };
const LEAN_RADIANS = 0.12;
const BLINK_MS = 180;
const BLINK_EVERY_MS: [number, number] = [2200, 5200];
const BREATH = { radians: 0.012, perSecond: 0.25 };

/** Moves the face toward what is asked, and keeps the figure alive with blinking and breathing. */
export function createExpression(random: () => number = Math.random) {
  let target = NEUTRAL_FACE;
  const now: Face = { ...NEUTRAL_FACE };
  const pause = () => BLINK_EVERY_MS[0] + random() * (BLINK_EVERY_MS[1] - BLINK_EVERY_MS[0]);
  const wave = (perSecond: number) => Math.sin(clock / 1000 * perSecond * 2 * Math.PI);
  let clock = 0;
  let untilBlink = pause();

  return {
    set(face: Face) { target = face; },
    update(dtMs: number): Expression {
      clock += dtMs;
      const k = 1 - Math.exp(-dtMs / FOLLOW_MS);
      for (const key of Object.keys(now) as (keyof Face)[]) now[key] += (target[key] - now[key]) * k;
      untilBlink -= dtMs;
      if (untilBlink < -BLINK_MS) untilBlink = pause();
      return {
        ...now,
        blink: untilBlink < 0 ? Math.sin(Math.min(1, -untilBlink / BLINK_MS) * Math.PI) : 0,
        yaw: now.shake * SHAKE.radians * wave(SHAKE.perSecond),
        pitch: now.lean * LEAN_RADIANS + now.nod * NOD.radians * Math.max(0, wave(NOD.perSecond)),
        breath: BREATH.radians * wave(BREATH.perSecond),
      };
    },
  };
}
