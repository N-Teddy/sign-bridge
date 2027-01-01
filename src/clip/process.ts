import type { Clip, Frame, Vec3 } from './types';

const SIDES = ['left', 'right'] as const;

/** Frame times are multiples of 33.33…, so a frame meant to sit on a trim point can miss it by a hair. */
const ROUNDING_MS = 0.01;

const lerpPoints = (a: Vec3[], b: Vec3[], k: number): Vec3[] =>
  a.map((p, i) => p.map((v, axis) => v + (b[i][axis] - v) * k) as Vec3);

const meanPoints = (sets: Vec3[][]): Vec3[] =>
  sets[0].map((p, i) => p.map((_, axis) => sets.reduce((sum, s) => sum + s[i][axis], 0) / sets.length) as Vec3);

function lerpHand(a: Vec3[] | null, b: Vec3[] | null, k: number): Vec3[] | null {
  return a && b ? lerpPoints(a, b, k) : a ?? b;
}

export function lerpFrame(a: Frame, b: Frame, k: number): Frame {
  return {
    t: a.t + (b.t - a.t) * k,
    pose: lerpPoints(a.pose, b.pose, k),
    left: lerpHand(a.left, b.left, k),
    right: lerpHand(a.right, b.right, k),
  };
}

function sampleFrames(frames: Frame[], t: number): Frame {
  if (t <= frames[0].t) return frames[0];
  const last = frames[frames.length - 1];
  if (t >= last.t) return last;
  const next = frames.findIndex(f => f.t > t);
  const a = frames[next - 1];
  const b = frames[next];
  return lerpFrame(a, b, (t - a.t) / (b.t - a.t));
}

export const clipDuration = (clip: Clip): number => clip.frames[clip.frames.length - 1].t;

export const sampleClip = (clip: Clip, tMs: number): Frame => sampleFrames(clip.frames, tMs);

export function resampleFrames(frames: Frame[], fps: number): Frame[] {
  if (frames.length === 0) return [];
  const start = frames[0].t;
  const step = 1000 / fps;
  const count = Math.floor((frames[frames.length - 1].t - start) / step + 1e-6) + 1;
  return Array.from({ length: count }, (_, i) => ({ ...sampleFrames(frames, start + i * step), t: i * step }));
}

export function fillHandGaps(frames: Frame[], maxGap = 5): Frame[] {
  const out = frames.map(f => ({ ...f }));
  for (const side of SIDES) {
    let lastSeen = -1;
    frames.forEach((frame, i) => {
      if (!frame[side]) return;
      const gap = i - lastSeen - 1;
      if (lastSeen >= 0 && gap > 0 && gap <= maxGap) {
        const a = frames[lastSeen];
        for (let j = lastSeen + 1; j < i; j++) {
          out[j][side] = lerpPoints(a[side]!, frame[side]!, (frames[j].t - a.t) / (frame.t - a.t));
        }
      }
      lastSeen = i;
    });
  }
  return out;
}

export function smoothFrames(frames: Frame[], window = 3): Frame[] {
  const half = Math.floor(window / 2);
  return frames.map((frame, i) => {
    const near = frames.slice(Math.max(0, i - half), i + half + 1);
    const hand = (side: 'left' | 'right') =>
      frame[side] && meanPoints(near.flatMap(f => (f[side] ? [f[side]] : [])));
    return { t: frame.t, pose: meanPoints(near.map(f => f.pose)), left: hand('left'), right: hand('right') };
  });
}

export function trimClip(clip: Clip, startMs: number, endMs: number): Clip {
  const kept = clip.frames.filter(f => f.t >= startMs - ROUNDING_MS && f.t <= endMs + ROUNDING_MS);
  if (kept.length < 2) throw new Error('The trimmed clip is too short: keep at least 2 frames');
  return { ...clip, frames: kept.map(f => ({ ...f, t: f.t - kept[0].t })) };
}

export function roundClip(clip: Clip, decimals = 4): Clip {
  const scale = 10 ** decimals;
  const round = (v: number) => Math.round(v * scale) / scale;
  const points = (ps: Vec3[]) => ps.map(p => p.map(round) as Vec3);
  return {
    ...clip,
    frames: clip.frames.map(f => ({
      t: round(f.t),
      pose: points(f.pose),
      left: f.left && points(f.left),
      right: f.right && points(f.right),
    })),
  };
}
