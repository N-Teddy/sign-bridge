import { mirrorFrames } from '../clip/span';
import type { Clip, Frame, Vec3 } from '../clip/types';

export interface LetterExample { letter: string; shape: Vec3[] }

/** Average distance between hand points, in hand sizes, above which a hand is no letter. */
const NO_LETTER = 0.4;
/** Another letter must be this much further away, or it stays undecided. */
const CLEARLY = 1.04;
const HOLD_MS = 450;
const DEPTH = 0.5;

function handShape(frame: Frame): Vec3[] | null {
  const own = frame.right ? frame : frame.left ? mirrorFrames([frame])[0] : null;
  const size = own?.right ? Math.hypot(...own.right[9]) : 0;
  return size < 0.01 ? null : own!.right!.map(p => p.map(v => v / size) as Vec3);
}

const distance = (a: Vec3[], b: Vec3[]) =>
  a.reduce((s, p, i) => s + Math.hypot(p[0] - b[i][0], p[1] - b[i][1], (p[2] - b[i][2]) * DEPTH), 0) / a.length;

/** J and Z are drawn in the air, so a still hand never means them. */
export function letterExamples(clips: Clip[]): LetterExample[] {
  return clips.filter(c => /^LETTER-[^JZ]$/.test(c.id)).flatMap(c => {
    const shape = handShape(c.frames[Math.floor(c.frames.length / 2)]);
    return shape ? [{ letter: c.id.slice(-1), shape }] : [];
  });
}

/** Reads letters from a hand that holds each of them still for a moment. */
export function createSpeller(examples: LetterExample[]) {
  let held: string | null = null;
  let since = 0;
  let written = false;
  return {
    /** The letter, once, in the picture in which it has been held long enough. */
    push(frame: Frame): string | null {
      const shape = handShape(frame);
      const near = shape
        ? examples.map(e => ({ letter: e.letter, d: distance(shape, e.shape) })).sort((a, b) => a.d - b.d) : [];
      const sure = near.length > 0 && near[0].d < NO_LETTER && (near.length < 2 || near[1].d > near[0].d * CLEARLY);
      const letter = sure ? near[0].letter : null;
      if (letter !== held) {
        held = letter;
        since = frame.t;
        written = false;
      }
      if (!held || written || frame.t - since < HOLD_MS) return null;
      written = true;
      return held;
    },
  };
}
