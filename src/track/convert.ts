import { HAND_POINTS, type Frame, type Vec3 } from '../clip/types';

export interface Lm { x: number; y: number; z: number }
interface Point { x: number; y: number }

/** MediaPipe indexes in POSE order: nose, shoulders, elbows, wrists, hips (left before right). */
const POSE_SOURCE = [0, 11, 12, 13, 14, 15, 16, 23, 24];
const MP_L_WRIST = 15;
const MP_R_WRIST = 16;
const MP_L_HIP = 23;
const MP_R_HIP = 24;
/** A hand further than this from both wrists, in image units, belongs to nobody we track. */
const MAX_WRIST_DISTANCE = 0.25;

/** MediaPipe has y down and z away from the camera; avatar space has y up and z toward it. */
export const toAvatarSpace = (p: Lm): Vec3 => [p.x, -p.y, -p.z];

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function assignHands(
  handWrists: Point[],
  poseWrists: { left: Point; right: Point },
): { left: number | null; right: number | null } {
  const pairs = handWrists
    .filter(w => Math.min(distance(w, poseWrists.left), distance(w, poseWrists.right)) <= MAX_WRIST_DISTANCE)
    .flatMap(w => (['left', 'right'] as const).map(side => ({
      hand: handWrists.indexOf(w), side, d: distance(w, poseWrists[side]),
    })))
    .sort((a, b) => a.d - b.d);
  const out: { left: number | null; right: number | null } = { left: null, right: null };
  for (const { hand, side } of pairs) {
    if (out[side] === null && out.left !== hand && out.right !== hand) out[side] = hand;
  }
  return out;
}

export function buildFrame(
  t: number,
  poseWorld: Lm[] | undefined,
  poseImage: Lm[] | undefined,
  hands: { world: Lm[]; image: Lm[] }[],
): Frame | null {
  if (!poseWorld?.length || !poseImage?.length) return null;
  const world = poseWorld.map(toAvatarSpace);
  const hips = world[MP_L_HIP].map((v, i) => (v + world[MP_R_HIP][i]) / 2) as Vec3;
  const sides = assignHands(
    hands.map(h => h.image[0]),
    { left: poseImage[MP_L_WRIST], right: poseImage[MP_R_WRIST] },
  );
  const hand = (index: number | null): Vec3[] | null => {
    if (index === null || hands[index].world.length !== HAND_POINTS) return null;
    const points = hands[index].world.map(toAvatarSpace);
    return points.map(p => minus(p, points[0]));
  };
  return {
    t,
    pose: POSE_SOURCE.map(i => minus(world[i], hips)),
    left: hand(sides.left),
    right: hand(sides.right),
  };
}
