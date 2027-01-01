import { POSE, type Frame, type Vec3 } from './types';

/** Metres a wrist must rise above where it hangs before it counts as signing. */
const MIN_RISE = 0.12;
/** ...and the share of its highest rise, so the way up from the hip is not part of a sign near the face. */
const RISE_SHARE = 0.3;
/** Metres per second. Hands going up to a sign or back down after it are faster than this. */
const TRAVEL_SPEED = 0.5;
/** At most this much is taken off each end for that, in case the sign itself is a quick lift or drop. */
const MAX_TRAVEL_MS = 250;

const WRIST = { left: POSE.L_WRIST, right: POSE.R_WRIST } as const;
const height = (f: Frame, side: 'left' | 'right') => f.pose[WRIST[side]][1];

/** The part of a video in which somebody signs, when it starts and ends with the arms hanging down. */
export function signSpan(frames: Frame[]): { startMs: number; endMs: number } | null {
  const signing = new Set<Frame>();
  for (const side of ['left', 'right'] as const) {
    const heights = frames.map(f => height(f, side));
    const rest = Math.min(heights[0], heights[heights.length - 1]);
    const needed = Math.max(MIN_RISE, (Math.max(...heights) - rest) * RISE_SHARE);
    for (const f of frames) if (f[side] && height(f, side) - rest >= needed) signing.add(f);
  }
  if (!signing.size) return null;
  const part = frames.slice(frames.findIndex(f => signing.has(f)), frames.findLastIndex(f => signing.has(f)) + 1);
  const start = skipRise(part);
  const end = skipRise([...part].reverse());
  return start.t < end.t ? { startMs: start.t, endMs: end.t } : { startMs: part[0].t, endMs: part[part.length - 1].t };
}

/** The first frame after the hand has stopped going up fast. Given the frames in reverse, it skips the way down. */
function skipRise(frames: Frame[]): Frame {
  const top = (f: Frame) => Math.max(height(f, 'left'), height(f, 'right'));
  let i = 0;
  while (i + 1 < frames.length) {
    const [a, b] = [frames[i], frames[i + 1]];
    const ms = Math.abs(b.t - a.t);
    if ((top(b) - top(a)) / (ms / 1000) <= TRAVEL_SPEED || Math.abs(b.t - frames[0].t) > MAX_TRAVEL_MS) break;
    i++;
  }
  return frames[i];
}

/** True when somebody signs with the left hand alone, which a right-handed signer would not do. */
export function signsWithLeft(frames: Frame[]): boolean {
  const raised = (side: 'left' | 'right') => {
    const heights = frames.map(f => height(f, side));
    return Math.max(...heights) - Math.min(heights[0], heights[heights.length - 1]) >= MIN_RISE;
  };
  return raised('left') && !raised('right');
}

const OTHER_SIDE = [
  POSE.NOSE, POSE.R_SHOULDER, POSE.L_SHOULDER, POSE.R_ELBOW, POSE.L_ELBOW,
  POSE.R_WRIST, POSE.L_WRIST, POSE.R_HIP, POSE.L_HIP,
];

/** The same signing by somebody who uses the other hand. */
export function mirrorFrames(frames: Frame[]): Frame[] {
  const flip = ([x, y, z]: Vec3): Vec3 => [x === 0 ? 0 : -x, y, z];
  return frames.map(f => ({
    t: f.t,
    pose: OTHER_SIDE.map(i => flip(f.pose[i])),
    left: f.right && f.right.map(flip),
    right: f.left && f.left.map(flip),
  }));
}

/** A pause shorter than this does not end a sign. */
const DIP_MS = 250;

/**
 * The longest part in which a hand is well raised. Somebody close to the camera
 * keeps a resting hand in the picture, and that is not part of the sign.
 * `share` is how far up between the lowest and the highest place a hand must be.
 */
export function raisedPart(frames: Frame[], share: number): Frame[] {
  const tops = frames.map(f => Math.max(f.left ? height(f, 'left') : -Infinity, f.right ? height(f, 'right') : -Infinity));
  const seen = tops.filter(Number.isFinite);
  const lowest = Math.min(...seen);
  const needed = lowest + (Math.max(...seen) - lowest) * share;
  let longest: Frame[] = [];
  let part: Frame[] = [];
  const keep = () => { if (part.length > longest.length) longest = part; };
  frames.forEach((f, i) => {
    if (tops[i] >= needed) part.push(f);
    else if (part.length && f.t - part[part.length - 1].t > DIP_MS) {
      keep();
      part = [];
    }
  });
  keep();
  return longest;
}
