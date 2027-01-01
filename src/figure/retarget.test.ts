import { Quaternion, Vector3 } from 'three';
import { REST_FRAME } from '../clip/rest';
import { POSE, type Vec3 } from '../clip/types';
import { mkFrame } from '../test-helpers';
import {
  aimRotation, ARM_BONES, basisRotation, FINGER_BONES, REQUIRED_BONES, solvePose, type Quat, type RestSkeleton,
} from './retarget';

const rot = (q: Quat, v: Vec3): Vec3 => new Vector3(...v).applyQuaternion(new Quaternion(...q)).toArray() as Vec3;
const mul = (a: Quat, b: Quat): Quat => new Quaternion(...a).multiply(new Quaternion(...b)).toArray() as Quat;
const expectVec = (got: Vec3, want: Vec3) => want.forEach((v, i) => expect(got[i]).toBeCloseTo(v, 5));
const expectQuat = (got: Quat, want: Quat) => {
  const sign = got.reduce((s, v, i) => s + v * want[i], 0) < 0 ? -1 : 1;
  want.forEach((v, i) => expect(got[i] * sign).toBeCloseTo(v, 5));
};

const tPose: RestSkeleton = {
  dir: Object.fromEntries([...ARM_BONES, ...FINGER_BONES].map(name => {
    const x = name.startsWith('left') ? 1 : -1;
    return [name, (name.includes('Thumb') ? [0.7 * x, 0, 0.7] : [x, 0, 0]) as Vec3];
  })),
  handBasis: {
    left: { forward: [1, 0, 0], across: [0, 0, 1] },
    right: { forward: [-1, 0, 0], across: [0, 0, 1] },
  },
};
const I: Quat = [0, 0, 0, 1];
const Z90: Quat = [0, 0, Math.SQRT1_2, Math.SQRT1_2];

test('there are 36 required bones', () => {
  expect(ARM_BONES).toHaveLength(4);
  expect(FINGER_BONES).toHaveLength(30);
  expect(new Set(REQUIRED_BONES).size).toBe(36);
});

test('aimRotation turns rest onto target', () =>
  expectVec(rot(aimRotation([1, 0, 0], [0, 1, 0], I), [1, 0, 0]), [0, 1, 0]));

test('aimRotation works under a rotated parent', () =>
  expectVec(rot(mul(Z90, aimRotation([1, 0, 0], [0, 0, 1], Z90)), [1, 0, 0]), [0, 0, 1]));

test('aimRotation survives opposite and empty targets', () => {
  expectVec(rot(aimRotation([1, 0, 0], [-1, 0, 0], I), [1, 0, 0]), [-1, 0, 0]);
  expect(aimRotation([1, 0, 0], [0, 0, 0], I)).toEqual(I);
});

test('basisRotation recovers a known rotation', () => {
  const rest = { forward: [1, 0, 0] as Vec3, across: [0, 0, 1] as Vec3 };
  const q = basisRotation(rest, { forward: rot(Z90, rest.forward), across: rot(Z90, rest.across) });
  expectVec(rot(q, [1, 0, 0]), [0, 1, 0]);
  expectVec(rot(q, [0, 0, 1]), [0, 0, 1]);
  expect(basisRotation(rest, { forward: [0, 0, 0], across: [0, 0, 0] })).toEqual(I);
});

test('solvePose raises the left arm straight up', () => {
  const f = structuredClone(REST_FRAME);
  f.pose[POSE.L_ELBOW] = [0.18, 0.75, 0];
  f.pose[POSE.L_WRIST] = [0.18, 1.0, 0];
  const out = solvePose(f, tPose);
  expectVec(rot(out.leftUpperArm, [1, 0, 0]), [0, 1, 0]);
  expectQuat(out.leftLowerArm, I);
});

test('solvePose points a finger where the tracked finger points, whatever the arm does', () => {
  const f = structuredClone(REST_FRAME);
  // Flat left hand pointing up with the index finger bent toward the camera.
  const hand = Array.from({ length: 21 }, () => [0, 0, 0] as Vec3);
  hand[9] = [0, 0.09, 0];
  hand[5] = [0.02, 0.09, 0];
  hand[17] = [-0.04, 0.08, 0];
  hand[6] = [0.02, 0.09, 0.03];
  f.left = hand;
  const out = solvePose(f, tPose);
  const world = ['leftUpperArm', 'leftLowerArm', 'leftHand', 'leftIndexProximal'].map(b => out[b]).reduce(mul);
  expectVec(rot(world, tPose.dir.leftIndexProximal), [0, 0, 1]);
});

test('solvePose returns identity and no NaN for missing hands', () => {
  const out = solvePose(REST_FRAME, tPose);
  expect(Object.keys(out).sort()).toEqual([...REQUIRED_BONES].sort());
  expectQuat(out.leftHand, I);
  expectQuat(out.rightIndexDistal, I);
  expect(Object.values(out).flat().every(Number.isFinite)).toBe(true);
});

test('solvePose survives a frame with every point in one place', () => {
  const f = mkFrame(0, 0, { left: true, right: true });
  expect(Object.values(solvePose(f, tPose)).flat().every(Number.isFinite)).toBe(true);
});
