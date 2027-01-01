import { REST_FRAME } from '../clip/rest';
import { POSE, type Vec3 } from '../clip/types';
import { HAND_SEGMENTS, stickGeometry } from './stick';

test('body only', () => {
  const g = stickGeometry(REST_FRAME);
  expect(g.points).toHaveLength(10);
  expect(g.segments).toHaveLength(9);
});

test('a hand sits on its wrist', () => {
  const f = { ...REST_FRAME, left: Array.from({ length: 21 }, (_, i) => [i * 0.01, 0, 0] as Vec3) };
  const g = stickGeometry(f);
  expect(g.points).toHaveLength(31);
  expect(g.segments).toHaveLength(30);
  expect(g.points[10]).toEqual(REST_FRAME.pose[POSE.L_WRIST]);
  expect(g.points[12][0]).toBeCloseTo(REST_FRAME.pose[POSE.L_WRIST][0] + 0.02);
  expect(Math.max(...g.segments.flat())).toBeLessThan(31);
});

test('HAND_SEGMENTS has 21 links over 21 points', () => {
  expect(HAND_SEGMENTS).toHaveLength(21);
  expect(new Set(HAND_SEGMENTS.flat()).size).toBe(21);
});
