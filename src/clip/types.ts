export type Vec3 = [number, number, number];

export const POSE = {
  NOSE: 0, L_SHOULDER: 1, R_SHOULDER: 2, L_ELBOW: 3, R_ELBOW: 4,
  L_WRIST: 5, R_WRIST: 6, L_HIP: 7, R_HIP: 8,
} as const;
export const POSE_POINTS = 9;
export const HAND_POINTS = 21;

/** Points are in avatar space: metres, origin between the hips, +X signer's left, +Y up, +Z to the camera. */
export interface Frame {
  t: number;
  pose: Vec3[];
  /** Relative to that hand's wrist, in MediaPipe hand order. */
  left: Vec3[] | null;
  right: Vec3[] | null;
}

export interface ClipSource {
  /** 'built' signs are put together from rules; the handshape comes from the dataset video they name. */
  kind: 'own-recording' | 'dataset' | 'built';
  signer: string;
  /** Our own record of the signer's consent. Datasets have their own, which we do not hold. */
  consent: boolean;
  /** For a dataset: its name, the page of this video, and the licence that lets us use it. */
  dataset?: string;
  link?: string;
  licence?: string;
}

export interface Clip {
  version: 1;
  id: string;
  fps: number;
  frames: Frame[];
  source: ClipSource;
}

function check(ok: unknown, problem: string): asserts ok {
  if (!ok) throw new Error(`Invalid clip: ${problem}`);
}

function checkPoints(points: unknown, count: number, where: string): void {
  check(Array.isArray(points) && points.length === count, `${where} must have ${count} points`);
  for (const p of points) {
    check(Array.isArray(p) && p.length === 3 && p.every(Number.isFinite), `${where} points must be 3 finite numbers`);
  }
}

export function validateClip(value: unknown): Clip {
  check(typeof value === 'object' && value !== null, 'not an object');
  const c = value as Clip;
  check(c.version === 1, 'version must be 1');
  check(typeof c.id === 'string' && /^[A-Z0-9-]+$/.test(c.id), 'id may only use A-Z, 0-9 and -');
  check(Number.isFinite(c.fps) && c.fps > 0, 'fps must be a positive number');
  check(Array.isArray(c.frames) && c.frames.length >= 2, 'frames must hold at least 2 frames');
  c.frames.forEach((f, i) => {
    check(typeof f === 'object' && f !== null, `frames[${i}] is not an object`);
    check(
      Number.isFinite(f.t) && (i === 0 ? f.t === 0 : f.t > c.frames[i - 1].t),
      `frames[${i}].t must start at 0 and be increasing`,
    );
    checkPoints(f.pose, POSE_POINTS, `frames[${i}].pose`);
    for (const side of ['left', 'right'] as const) {
      if (f[side] !== null) checkPoints(f[side], HAND_POINTS, `frames[${i}].${side}`);
    }
  });
  const s = c.source;
  check(typeof s === 'object' && s !== null, 'source is missing');
  check(['own-recording', 'dataset', 'built'].includes(s.kind), 'source.kind is unknown');
  check(typeof s.signer === 'string' && s.signer.trim() !== '', 'source.signer is missing');
  if (s.kind === 'own-recording') check(s.consent === true, 'the signer\'s consent is not recorded');
  else {
    check(s.dataset, 'source.dataset must name the dataset');
    check(s.link?.startsWith('https://'), 'source.link must point to the original video');
    check(s.licence, 'source.licence must name the licence');
  }
  return c;
}
