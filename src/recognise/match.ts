import { mirrorFrames, raisedPart } from '../clip/span';
import { POSE, type Frame, type Vec3 } from '../clip/types';

/**
 * One hand at one moment as a row of numbers: its place from the chest and from
 * the nose in shoulder widths, its 20 points in hand sizes, and how it moves.
 * A left hand is mirrored, so that both hands can be compared in the same way.
 */
type Hand = number[];
type Moment = [right: Hand | null, left: Hand | null];
/** A sign as a fixed number of moments, free of who made it, how fast and where they stood. */
export type PreparedSign = Moment[];
export interface Template { id: string; sign: PreparedSign }
export interface Match { id: string; distance: number }
/** Lower triangle that turns hands into numbers of equal weight; see learnScale. */
export type Scale = number[][];

const MOMENTS = 14;
/** How far up a hand must be to be signing, between its lowest and highest place in the sign. */
const RAISED_SHARE = 0.5;
/** A slow camera sees a quick sign only a few times. Then every picture counts, also those on the way up and down. */
const FEWEST_PICTURES = 4;
/** How far apart in time two moments may be matched, in moments. */
const TIME_SLACK = 4;
/** The cost of a hand that is in one sign and not in the other. */
const MISSING_HAND = 1;
/** A sign is as near as its nearest examples are on average: one odd example must not decide. */
const NEAREST = 2;
/** With many examples a sign has many chances to be near. This makes up for it where there is only one. */
const ONLY_EXAMPLE = 0.95;
/** How far the links between numbers are weakened, because they are learned from few people. */
const SHRINK = 0.1;
/** Keeps a number that hardly varies between people from outweighing all others. */
const LEAST_VARIANCE = 1e-4;

const minus = (a: number[], b: number[]) => a.map((v, i) => v - b[i]);

function readHand(frame: Frame, side: 'right' | 'left'): Hand | null {
  const points = frame[side];
  const [l, r] = [frame.pose[POSE.L_SHOULDER], frame.pose[POSE.R_SHOULDER]];
  const width = Math.hypot(...minus(l, r));
  const size = points ? Math.hypot(...points[9]) : 0;
  if (!points || width < 0.02 || size < 0.01) return null;
  const wrist = frame.pose[side === 'right' ? POSE.R_WRIST : POSE.L_WRIST];
  const chest = l.map((v, i) => (v + r[i]) / 2);
  const scaled = ([x, y, z]: number[], by: number) => [(side === 'left' ? -x : x) / by, y / by, z / by];
  return [
    ...scaled(minus(wrist, chest), width), ...scaled(minus(wrist, frame.pose[POSE.NOSE]), width),
    ...points.slice(1).flatMap((p: Vec3) => scaled(p, size)),
  ];
}

/** Null when no hand was seen. */
export function prepareSign(frames: Frame[]): PreparedSign | null {
  const count = (side: 'right' | 'left') => frames.filter(f => f[side]).length;
  // Mostly the left hand alone: a left-handed signer. The examples are all right-handed.
  const own = count('left') > count('right') * 3 ? mirrorFrames(frames) : frames;
  const withHands = (list: Frame[]) => list.filter(f => f.right || f.left);
  const raised = withHands(raisedPart(own, RAISED_SHARE));
  const seen = raised.length >= FEWEST_PICTURES ? raised : withHands(own);
  if (seen.length < 2) return null;
  const [start, end] = [seen[0].t, seen[seen.length - 1].t];
  const hands = Array.from({ length: MOMENTS }, (_, i) => {
    const t = start + (end - start) * i / (MOMENTS - 1);
    const near = seen.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    return [readHand(near, 'right'), readHand(near, 'left')];
  });
  if (!hands.some(m => m[0] || m[1])) return null;
  return hands.map((m, i) => m.map((hand, side) => {
    const before = hands[Math.max(0, i - 2)][side];
    const after = hands[Math.min(MOMENTS - 1, i + 2)][side];
    return hand && [...hand, ...(before && after ? minus(after.slice(0, 3), before.slice(0, 3)) : [0, 0, 0])];
  }) as Moment);
}

/**
 * Learns from several people making the same signs what varies between people,
 * such as the height of the hands, and so says little about which sign it is.
 */
export function learnScale(examples: Template[]): Scale {
  const size = examples[0].sign.flat().find(h => h)!.length;
  const sum = Array.from({ length: size }, () => new Float64Array(size));
  let count = 0;
  const bySign = new Map<string, PreparedSign[]>();
  for (const { id, sign } of examples) bySign.set(id, [...(bySign.get(id) ?? []), sign]);
  for (const signs of bySign.values()) {
    for (let i = 0; i < MOMENTS; i++) {
      const hands = signs.map(s => s[i][0]).filter(h => h !== null);
      if (hands.length < 3) continue;
      const mean = hands[0].map((_, j) => hands.reduce((s, h) => s + h[j], 0) / hands.length);
      for (const hand of hands) {
        const off = minus(hand, mean);
        for (let a = 0; a < size; a++) for (let b = 0; b <= a; b++) sum[a][b] += off[a] * off[b];
      }
      count += hands.length - 1;
    }
  }
  // Cholesky: the lower triangle L with L·Lᵀ = the covariance.
  const lower: Scale = [];
  for (let a = 0; a < size; a++) {
    lower.push([]);
    for (let b = 0; b <= a; b++) {
      let rest = sum[a][b] / count * (a === b ? 1 : 1 - SHRINK) + (a === b ? LEAST_VARIANCE : 0);
      for (let k = 0; k < b; k++) rest -= lower[a][k] * lower[b][k];
      lower[a].push(a === b ? Math.sqrt(Math.max(rest, LEAST_VARIANCE / 10)) : rest / lower[b][b]);
    }
  }
  return lower;
}

const applyScale = (scale: Scale, sign: PreparedSign) => sign.map(m => m.map(hand => {
  if (!hand) return null;
  const out = new Float64Array(hand.length);
  for (let i = 0; i < hand.length; i++) {
    let v = hand[i];
    for (let k = 0; k < i; k++) v -= scale[i][k] * out[k];
    out[i] = v / scale[i][i];
  }
  return out;
}));
type ScaledSign = ReturnType<typeof applyScale>;

/** About 1 for two people making the same sign. */
function momentDistance(a: ScaledSign[number], b: ScaledSign[number]): number {
  let sum = 0;
  for (let side = 0; side < 2; side++) {
    const [x, y] = [a[side], b[side]];
    if (!x && !y) continue;
    if (!x || !y) {
      sum += MISSING_HAND;
      continue;
    }
    let squares = 0;
    for (let i = 0; i < x.length; i++) squares += (x[i] - y[i]) ** 2;
    sum += Math.sqrt(squares / (2 * x.length));
  }
  return sum;
}

/** Dynamic time warping: the cheapest way to lay one sign over the other when their timing differs. */
function signDistance(a: ScaledSign, b: ScaledSign): number {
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

/** Gives every sign once, best first. */
export function createMatcher(templates: Template[], scale: Scale): (sign: PreparedSign) => Match[] {
  const known = templates.map(t => ({ id: t.id, sign: applyScale(scale, t.sign) }));
  return sign => {
    const scaled = applyScale(scale, sign);
    const distances = new Map<string, number[]>();
    for (const t of known) distances.set(t.id, [...(distances.get(t.id) ?? []), signDistance(scaled, t.sign)]);
    return [...distances].map(([id, all]) => {
      const nearest = all.sort((a, b) => a - b).slice(0, NEAREST);
      const mean = nearest.reduce((a, b) => a + b, 0) / nearest.length;
      return { id, distance: all.length === 1 ? mean * ONLY_EXAMPLE : mean };
    }).sort((a, b) => a.distance - b.distance);
  };
}

/** Whole hundredths, which keeps the file with everybody's examples small. */
export type PackedSign = ((number[] | 0)[])[];
export const packSign = (sign: PreparedSign): PackedSign =>
  sign.map(m => m.map(hand => (hand ? hand.map(v => Math.round(v * 100)) : 0)));
export const unpackSign = (packed: PackedSign): PreparedSign =>
  packed.map(m => m.map(hand => (hand ? hand.map(v => v / 100) : null)) as Moment);
