import { REST_FRAME } from '../clip/rest';
import { POSE, type Frame, type Vec3 } from '../clip/types';
import { mkFrame } from '../test-helpers';
import { fitArms, type Body } from './fit';

/** A figure with a longer neck, narrower shoulders and shorter arms than the signer below. */
const body: Body = {
  shoulder: { left: [0.1, 0.4, 0], right: [-0.1, 0.4, 0] }, nose: [0, 0.66, 0.1], upper: 0.22, lower: 0.22, hand: 0.07,
};
const TIPS = [4, 8, 12, 16, 20];
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const length = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = (a: Vec3, b: Vec3): Vec3 => b.map((v, i) => (v - a[i]) / length(a, b)) as Vec3;
const expectVec = (got: Vec3, want: Vec3, digits = 5) => want.forEach((v, i) => expect(got[i]).toBeCloseTo(v, digits));

/** A hand whose knuckle is 9 cm and whose fingertips are all 15 cm from the wrist, in direction d. */
const handTo = (d: Vec3): Vec3[] =>
  Array.from({ length: 21 }, (_, i) => d.map(v => v * (i === 0 ? 0 : TIPS.includes(i) ? 0.15 : 0.09)) as Vec3);

const signer = (): Frame => {
  const f = structuredClone(REST_FRAME);
  f.pose[POSE.NOSE] = [0, 0.6, 0.2];
  f.pose[POSE.L_SHOULDER] = [0.17, 0.44, 0.05];
  f.pose[POSE.R_SHOULDER] = [-0.17, 0.44, 0.05];
  return f;
};
/** Puts the fingertips of one hand at a point, with the fingers pointing in direction d. */
function touch(f: Frame, side: 'left' | 'right', at: Vec3, d: Vec3): void {
  const x = side === 'left' ? 1 : -1;
  f[side] = handTo(d);
  f.pose[side === 'left' ? POSE.L_WRIST : POSE.R_WRIST] = add(at, d, -0.15);
  f.pose[side === 'left' ? POSE.L_ELBOW : POSE.R_ELBOW] = [0.3 * x, 0.25, 0.15];
}
const tips = (f: Frame, side: 'left' | 'right') =>
  add(f.pose[side === 'left' ? POSE.L_WRIST : POSE.R_WRIST], f[side]![8], body.hand / 0.09);

test('fingers that touch the signer\'s nose touch the figure\'s nose', () => {
  const f = signer();
  touch(f, 'right', [0, 0.6, 0.2], [0.6, 0.8, 0]);
  expectVec(tips(fitArms(f, body), 'right'), body.nose);
});

test('hands that touch each other still do', () => {
  const f = signer();
  touch(f, 'right', [0, 0.35, 0.25], [1, 0, 0]);
  touch(f, 'left', [0, 0.35, 0.25], [-1, 0, 0]);
  const out = fitArms(f, body);
  expectVec(tips(out, 'right'), tips(out, 'left'));
});

test('hanging arms keep their direction', () => {
  const out = fitArms(REST_FRAME, body);
  for (const [a, b] of [[POSE.R_SHOULDER, POSE.R_ELBOW], [POSE.R_ELBOW, POSE.R_WRIST]]) {
    expectVec(unit(out.pose[a], out.pose[b]), unit(REST_FRAME.pose[a], REST_FRAME.pose[b]));
  }
});

test('the arm bones keep their length, also when the target is out of reach', () => {
  const f = signer();
  touch(f, 'right', [-0.9, 0.9, 0.6], [-1, 0, 0]);
  const { pose } = fitArms(f, body);
  expect(length(pose[POSE.R_SHOULDER], pose[POSE.R_ELBOW])).toBeCloseTo(body.upper, 4);
  expect(length(pose[POSE.R_ELBOW], pose[POSE.R_WRIST])).toBeCloseTo(body.lower, 4);
});

test('the elbow points outward and stays below a hand at the face', () => {
  const f = signer();
  touch(f, 'right', [0, 0.6, 0.2], [0.6, 0.8, 0]);
  const { pose } = fitArms(f, body);
  expect(pose[POSE.R_ELBOW][1]).toBeLessThan(pose[POSE.R_WRIST][1] - 0.1);
  expect(pose[POSE.R_ELBOW][0]).toBeLessThan(pose[POSE.R_SHOULDER][0]);
});

test('a frame with every point in one place gives no NaN', () =>
  expect(fitArms(mkFrame(0, 0, { left: true, right: true }), body).pose.flat().every(Number.isFinite)).toBe(true));

test('the signer\'s own frame is not changed', () => {
  const f = signer();
  touch(f, 'right', [0, 0.6, 0.2], [0.6, 0.8, 0]);
  const before = structuredClone(f);
  fitArms(f, body);
  expect(f).toEqual(before);
});
