import { Matrix4, Quaternion, Vector3 } from 'three';
import { POSE, type Frame, type Vec3 } from '../clip/types';

export type Quat = [number, number, number, number];
/** forward: wrist to middle knuckle. across: little-finger knuckle to index knuckle. */
export type HandBasis = { forward: Vec3; across: Vec3 };
/** Which way each bone points in the avatar's rest pose, in avatar space. */
export interface RestSkeleton {
  dir: Record<string, Vec3>;
  handBasis: { left: HandBasis; right: HandBasis };
}

const SIDES = ['left', 'right'] as const;
/** Per finger: bone name endings and the first of the four hand points they run along. */
const FINGERS: [string, [string, string, string], number][] = [
  ['Thumb', ['Metacarpal', 'Proximal', 'Distal'], 1],
  ['Index', ['Proximal', 'Intermediate', 'Distal'], 5],
  ['Middle', ['Proximal', 'Intermediate', 'Distal'], 9],
  ['Ring', ['Proximal', 'Intermediate', 'Distal'], 13],
  ['Little', ['Proximal', 'Intermediate', 'Distal'], 17],
];
const EPSILON = 1e-6;
const identity = (): Quat => [0, 0, 0, 1];

export const ARM_BONES = SIDES.flatMap(s => [`${s}UpperArm`, `${s}LowerArm`]);
export const FINGER_BONES = SIDES.flatMap(s => FINGERS.flatMap(([f, parts]) => parts.map(p => `${s}${f}${p}`)));
export const REQUIRED_BONES = [...ARM_BONES, ...SIDES.map(s => `${s}Hand`), ...FINGER_BONES];

const vec = (v: Vec3) => new Vector3(...v);
const quat = (q: Quat) => new Quaternion(...q);
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export function aimRotation(restDir: Vec3, targetDir: Vec3, parentWorld: Quat): Quat {
  const rest = vec(restDir);
  const target = vec(targetDir);
  if (rest.length() < EPSILON || target.length() < EPSILON) return identity();
  rest.normalize();
  target.normalize().applyQuaternion(quat(parentWorld).invert());
  if (rest.dot(target) < -1 + EPSILON) {
    // Opposite directions: turn half way round any axis at right angles.
    const axis = new Vector3(0, 1, 0).cross(rest);
    if (axis.length() < EPSILON) axis.set(1, 0, 0);
    return new Quaternion().setFromAxisAngle(axis.normalize(), Math.PI).toArray() as Quat;
  }
  return new Quaternion().setFromUnitVectors(rest, target).toArray() as Quat;
}

function orientation({ forward, across }: HandBasis): Matrix4 | null {
  const x = vec(forward);
  if (x.length() < EPSILON) return null;
  x.normalize();
  const y = vec(across);
  y.addScaledVector(x, -y.dot(x));
  if (y.length() < EPSILON) return null;
  y.normalize();
  return new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y));
}

export function basisRotation(rest: HandBasis, target: HandBasis): Quat {
  const from = orientation(rest);
  const to = orientation(target);
  if (!from || !to) return identity();
  return new Quaternion().setFromRotationMatrix(to.multiply(from.transpose())).toArray() as Quat;
}

export function solvePose(frame: Frame, rest: RestSkeleton): Record<string, Quat> {
  const out: Record<string, Quat> = {};
  const aim = (bone: string, from: Vec3, to: Vec3, parent: Quaternion): Quaternion => {
    out[bone] = aimRotation(rest.dir[bone], minus(to, from), parent.toArray() as Quat);
    return parent.clone().multiply(quat(out[bone]));
  };
  for (const side of SIDES) {
    const [shoulder, elbow, wrist] = side === 'left'
      ? [POSE.L_SHOULDER, POSE.L_ELBOW, POSE.L_WRIST]
      : [POSE.R_SHOULDER, POSE.R_ELBOW, POSE.R_WRIST];
    const upper = aim(`${side}UpperArm`, frame.pose[shoulder], frame.pose[elbow], new Quaternion());
    const lower = aim(`${side}LowerArm`, frame.pose[elbow], frame.pose[wrist], upper);
    const points = frame[side];
    if (!points) {
      for (const bone of REQUIRED_BONES) if (bone.startsWith(side) && !(bone in out)) out[bone] = identity();
      continue;
    }
    const target: HandBasis = { forward: minus(points[9], points[0]), across: minus(points[5], points[17]) };
    const usable = orientation(target) !== null;
    const hand = usable ? quat(basisRotation(rest.handBasis[side], target)) : lower.clone();
    out[`${side}Hand`] = lower.clone().invert().multiply(hand).toArray() as Quat;
    for (const [finger, parts, first] of FINGERS) {
      let parent = hand;
      parts.forEach((part, i) => {
        parent = aim(`${side}${finger}${part}`, points[first + i], points[first + i + 1], parent);
      });
    }
  }
  return out;
}
