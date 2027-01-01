import { Vector3 } from 'three';
import { POSE, type Frame, type Vec3 } from '../clip/types';

/** Measurements of a figure, in avatar space and metres. */
export interface Body {
  shoulder: { left: Vec3; right: Vec3 };
  nose: Vec3;
  upper: number;
  lower: number;
  /** Wrist to middle knuckle. */
  hand: number;
}

const FINGERTIPS = [4, 8, 12, 16, 20];
/** Wrist heights above the hips between which an arm goes from hanging down to signing. */
const HANGING = 0.02;
const SIGNING = 0.15;
const SMALL = 0.02;

const vec = (v: Vec3) => new Vector3(...v);
const smoothstep = (v: number, from: number, to: number) => {
  const k = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
const ratio = (figure: number, signer: number) => (Math.abs(signer) < SMALL ? 1 : figure / signer);

/** Maps places on and around the signer's body to the same places on the figure: nose to nose, hips to hips. */
function placeMap(frame: Frame, body: Body): (p: Vector3) => Vector3 {
  const [l, r, nose] = [POSE.L_SHOULDER, POSE.R_SHOULDER, POSE.NOSE].map(i => vec(frame.pose[i]));
  const from = l.clone().add(r).multiplyScalar(0.5);
  const [L, R, N] = [body.shoulder.left, body.shoulder.right, body.nose].map(vec);
  const to = L.clone().add(R).multiplyScalar(0.5);
  const noseFrom = nose.sub(from);
  const noseTo = N.sub(to);
  const width = ratio(L.distanceTo(R), l.distanceTo(r));
  const above = ratio(noseTo.y, noseFrom.y);
  const below = ratio(to.y, from.y);
  return p => {
    const d = p.clone().sub(from);
    const level = noseFrom.y < SMALL ? 0 : Math.min(1, Math.max(0, d.y / noseFrom.y));
    return new Vector3(
      to.x + d.x * width + level * (noseTo.x - noseFrom.x * width),
      to.y + d.y * (d.y > 0 ? above : below),
      to.z + d.z * width + level * (noseTo.z - noseFrom.z * width),
    );
  };
}

const along = (start: Vector3, from: Vector3, to: Vector3, length: number) => {
  const d = to.clone().sub(from);
  return start.clone().addScaledVector(d.length() < 1e-6 ? new Vector3(0, -1, 0) : d.normalize(), length);
};

/** Where the elbow goes when the hand has to be at `wrist`, bending toward `hint`. */
export function bendElbow(shoulder: Vector3, wrist: Vector3, hint: Vector3, upper: number, lower: number) {
  const reach = wrist.clone().sub(shoulder);
  const d = Math.min(upper + lower - 1e-4, Math.max(Math.abs(upper - lower) + 1e-4, reach.length()));
  if (reach.length() < 1e-6) reach.set(0, -1, 0);
  reach.normalize();
  const side = hint.clone().sub(shoulder);
  side.addScaledVector(reach, -side.dot(reach));
  if (side.length() < 1e-4) {
    side.set(0, -1, -0.5);
    side.addScaledVector(reach, -side.dot(reach));
  }
  side.normalize();
  const near = (upper * upper - lower * lower + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(0, upper * upper - near * near));
  return {
    elbow: shoulder.clone().addScaledVector(reach, near).addScaledVector(side, out),
    wrist: shoulder.clone().addScaledVector(reach, d),
  };
}

/**
 * The same signing on a body of other proportions. Where a hand is matters in a sign, so the fingertips go to the
 * same place on the figure's face or chest, and the elbow follows. Hanging arms only copy their direction.
 */
export function fitArms(frame: Frame, body: Body): Frame {
  const place = placeMap(frame, body);
  const pose = [...frame.pose];
  for (const side of ['left', 'right'] as const) {
    const [s, e, w] = side === 'left'
      ? [POSE.L_SHOULDER, POSE.L_ELBOW, POSE.L_WRIST]
      : [POSE.R_SHOULDER, POSE.R_ELBOW, POSE.R_WRIST];
    const [shoulder, elbow, wrist] = [s, e, w].map(i => vec(frame.pose[i]));
    const start = vec(body.shoulder[side]);
    const copiedElbow = along(start, shoulder, elbow, body.upper);
    const copiedWrist = along(copiedElbow, elbow, wrist, body.lower);

    const hand = frame[side];
    const tips = new Vector3();
    if (hand) for (const i of FINGERTIPS) tips.add(vec(hand[i]).divideScalar(FINGERTIPS.length));
    const size = hand ? ratio(body.hand, vec(hand[9]).length()) : 1;
    const placed = place(wrist.clone().add(tips)).addScaledVector(tips, -size);

    const target = copiedWrist.clone().lerp(placed, smoothstep(wrist.y, HANGING, SIGNING));
    const arm = bendElbow(start, target, copiedElbow, body.upper, body.lower);
    pose[s] = body.shoulder[side];
    pose[e] = arm.elbow.toArray() as Vec3;
    pose[w] = arm.wrist.toArray() as Vec3;
  }
  return { ...frame, pose };
}
