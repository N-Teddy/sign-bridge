import { POSE, type Frame, type Vec3 } from './types';

/** Metres a wrist must rise above where it hangs before it counts as signing. */
const MIN_RISE = 0.12;
/** ...and the share of its highest rise, so the way up from the hip is not part of a sign near the face. */
const RISE_SHARE = 0.3;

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
  const times = [...signing].map(f => f.t);
  return { startMs: Math.min(...times), endMs: Math.max(...times) };
}

/** True when the left hand moves more than the right one. */
export function signsWithLeft(frames: Frame[]): boolean {
  const path = (side: 'left' | 'right') => frames.slice(1).reduce((sum, f, i) => {
    const [a, b] = [frames[i].pose[WRIST[side]], f.pose[WRIST[side]]];
    return sum + Math.hypot(a[0] - b[0], a[1] - b[1]);
  }, 0);
  return path('left') > path('right');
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
