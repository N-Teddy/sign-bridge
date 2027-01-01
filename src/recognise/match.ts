import { mirrorFrames, raisedPart } from '../clip/span';
import { POSE, type Frame, type Vec3 } from '../clip/types';

/** One moment of one hand: where it is, measured in shoulder widths from the chest, and its shape in hand sizes. */
interface Hand { place: Vec3; shape: Vec3[] }
type Moment = { right: Hand | null; left: Hand | null };
/** A sign as a fixed number of moments, free of who made it, how fast and where they stood. */
export type PreparedSign = Moment[];
export interface Template { id: string; sign: PreparedSign }
export interface Match { id: string; distance: number }

const MOMENTS = 14;
/** How far up a hand must be to be signing, between its lowest and highest place in the sign. */
const RAISED_SHARE = 0.6;
/** How far apart in time two moments may be matched, in moments. */
const TIME_SLACK = 4;
/** Depth is the least certain direction of the tracking. */
const DEPTH = 0.4;
const PLACE_WEIGHT = 1;
const SHAPE_WEIGHT = 0.9;
/** The cost of a hand that is in one sign and not in the other. */
const MISSING_HAND = 1;

const SIDES = ['right', 'left'] as const;
const WRIST = { right: POSE.R_WRIST, left: POSE.L_WRIST };
const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] - b[2]) * DEPTH);

function readHand(frame: Frame, side: 'right' | 'left'): Hand | null {
  const points = frame[side];
  const [l, r] = [frame.pose[POSE.L_SHOULDER], frame.pose[POSE.R_SHOULDER]];
  const width = Math.hypot(...l.map((v, i) => v - r[i]));
  const size = points ? Math.hypot(...points[9]) : 0;
  if (!points || width < 0.02 || size < 0.01) return null;
  const wrist = frame.pose[WRIST[side]];
  return {
    place: wrist.map((v, i) => (v - (l[i] + r[i]) / 2) / width) as Vec3,
    shape: points.map(p => p.map(v => v / size) as Vec3),
  };
}

/** Null when no hand was seen. */
export function prepareSign(frames: Frame[]): PreparedSign | null {
  const count = (side: 'right' | 'left') => frames.filter(f => f[side]).length;
  // Mostly the left hand alone: a left-handed signer. The examples are all right-handed.
  const own = count('left') > count('right') * 3 ? mirrorFrames(frames) : frames;
  const seen = raisedPart(own, RAISED_SHARE).filter(f => f.right || f.left);
  if (seen.length < 2) return null;
  const [start, end] = [seen[0].t, seen[seen.length - 1].t];
  const moments = Array.from({ length: MOMENTS }, (_, i): Moment => {
    const t = start + (end - start) * i / (MOMENTS - 1);
    const near = seen.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    return { right: readHand(near, 'right'), left: readHand(near, 'left') };
  });
  return moments.some(m => m.right || m.left) ? moments : null;
}

function momentDistance(a: Moment, b: Moment): number {
  let sum = 0;
  for (const side of SIDES) {
    const [x, y] = [a[side], b[side]];
    if (!x && !y) continue;
    if (!x || !y) sum += MISSING_HAND;
    else {
      const shape = x.shape.reduce((s, p, i) => s + gap(p, y.shape[i]), 0) / x.shape.length;
      sum += PLACE_WEIGHT * gap(x.place, y.place) + SHAPE_WEIGHT * shape;
    }
  }
  return sum;
}

/** Dynamic time warping: the cheapest way to lay one sign over the other when their timing differs. */
function signDistance(a: PreparedSign, b: PreparedSign): number {
  let previous: number[] = [];
  for (let i = 0; i < a.length; i++) {
    const row: number[] = Array(b.length).fill(Infinity);
    for (let j = Math.max(0, i - TIME_SLACK); j <= Math.min(b.length - 1, i + TIME_SLACK); j++) {
      const before = i === 0 && j === 0 ? 0
        : Math.min(previous[j] ?? Infinity, previous[j - 1] ?? Infinity, row[j - 1] ?? Infinity);
      row[j] = before + momentDistance(a[i], b[j]);
    }
    previous = row;
  }
  return previous[b.length - 1] / a.length;
}

/** Every sign once, by its closest example, best first. */
export function rankSigns(sign: PreparedSign, templates: Template[]): Match[] {
  const best = new Map<string, number>();
  for (const t of templates) {
    best.set(t.id, Math.min(best.get(t.id) ?? Infinity, signDistance(sign, t.sign)));
  }
  return [...best].map(([id, distance]) => ({ id, distance })).sort((a, b) => a.distance - b.distance);
}
