import { REST_FRAME } from '../clip/rest';
import { POSE, type Frame, type Vec3 } from '../clip/types';
import { createSegmenter } from './segment';

const hand: Vec3[] = Array.from({ length: 21 }, (_, i) => [0, i * 0.005, 0]);
const at = (t: number, height: number, seen = true): Frame => {
  const pose = [...REST_FRAME.pose];
  pose[POSE.R_WRIST] = [-0.15, height, 0.2];
  return { t, pose, left: null, right: seen ? hand : null };
};
/** One picture every 100 ms with the hand at these heights. */
const run = (heights: number[], seen?: (i: number) => boolean) => {
  const s = createSegmenter();
  return heights.map((h, i) => s.push(at(i * 100, h, seen?.(i) ?? h > 0.1))).flatMap((x, i) => (x ? [{ i, frames: x }] : []));
};
const down = (n: number) => Array(n).fill(-0.05);
const up = (n: number) => Array(n).fill(0.4);

test('a sign ends when the hands go down', () => {
  const found = run([...down(3), ...up(8), ...down(5)]);
  expect(found).toHaveLength(1);
  expect(found[0].frames[0].t).toBe(300);
  expect(found[0].frames.at(-1)!.t).toBe(1000);
});

test('two signs with the hands down in between are two signs', () =>
  expect(run([...down(2), ...up(6), ...down(5), ...up(6), ...down(5)])).toHaveLength(2));

test('losing the hand for a moment does not cut the sign', () =>
  expect(run([...down(2), ...up(9), ...down(5)], i => i >= 2 && i < 11 && i !== 6)).toHaveLength(1));

test('a twitch is not a sign', () => expect(run([...down(3), 0.4, ...down(6)])).toHaveLength(0));

test('tells whether somebody is signing', () => {
  const s = createSegmenter();
  s.push(at(0, -0.05, false));
  expect(s.signing).toBe(false);
  s.push(at(100, 0.4));
  s.push(at(200, 0.4));
  expect(s.signing).toBe(true);
});
