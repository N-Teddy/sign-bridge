import { POSE } from '../clip/types';
import { assignHands, buildFrame, toAvatarSpace } from './convert';

test('toAvatarSpace flips y and z', () => expect(toAvatarSpace({ x: 1, y: 2, z: 3 })).toEqual([1, -2, -3]));

const wrists = { left: { x: 0.7, y: 0.5 }, right: { x: 0.3, y: 0.5 } };

test('assignHands matches by distance', () =>
  expect(assignHands([{ x: 0.31, y: 0.5 }, { x: 0.69, y: 0.5 }], wrists)).toEqual({ left: 1, right: 0 }));

test('assignHands resolves two hands near one wrist', () =>
  expect(assignHands([{ x: 0.68, y: 0.5 }, { x: 0.6, y: 0.5 }], wrists)).toEqual({ left: 0, right: 1 }));

test('assignHands drops a far hand and handles none', () => {
  expect(assignHands([{ x: 0.5, y: 0.05 }], wrists)).toEqual({ left: null, right: null });
  expect(assignHands([], wrists)).toEqual({ left: null, right: null });
});

test('buildFrame centres on the hips and makes hands wrist-relative', () => {
  const world = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
  world[23] = { x: 0.2, y: 0.1, z: 0 };
  world[24] = { x: 0, y: 0.1, z: 0 };
  const image = world.map(() => ({ x: 0.5, y: 0.5, z: 0 }));
  image[15] = { x: 0.7, y: 0.5, z: 0 };
  image[16] = { x: 0.3, y: 0.5, z: 0 };
  const hand = {
    world: Array.from({ length: 21 }, (_, i) => ({ x: 1 + i, y: 0, z: 0 })),
    image: Array.from({ length: 21 }, () => ({ x: 0.7, y: 0.5, z: 0 })),
  };
  const f = buildFrame(5, world, image, [hand])!;
  expect(f.t).toBe(5);
  expect(f.pose[POSE.L_HIP][0]).toBeCloseTo(0.1);
  expect(f.pose[POSE.L_HIP][1]).toBeCloseTo(0);
  expect(f.left![0].every(v => Math.abs(v) < 1e-9)).toBe(true);
  expect(f.left![2][0]).toBeCloseTo(2);
  expect(f.right).toBeNull();
});

test('buildFrame returns null without a pose', () => expect(buildFrame(0, undefined, undefined, [])).toBeNull());
