import { REST_FRAME } from '../clip/rest';
import { POSE, validateClip, type Frame, type Vec3 } from '../clip/types';
import { buildClip, place } from './build';

/** Right hand, fingers up, palm to the camera: the index knuckle is on the signer's left. */
const flat: Vec3[] = Array.from({ length: 21 }, (_, i) => [0, i === 0 ? 0 : 0.1, 0]);
flat[5] = [0.03, 0.1, 0];
flat[9] = [0, 0.1, 0];
flat[17] = [-0.04, 0.1, 0];
const source = { kind: 'built' as const, signer: 'rules', consent: false, dataset: 'D', link: 'https://x.org/1', licence: 'L' };
const close = (a: Vec3, b: Vec3, digits = 5) => b.forEach((v, i) => expect(a[i]).toBeCloseTo(v, digits));

test('place puts the wrist somewhere and turns the hand', () => {
  const f = place(REST_FRAME, 'right', { shape: flat, at: [-0.1, 0.4, 0.3], forward: [1, 0, 0], thumbSide: [0, 0, 1] });
  close(f.pose[POSE.R_WRIST], [-0.1, 0.4, 0.3], 3);
  close(f.right![9], [0.1, 0, 0]);
  expect(f.right![5][2]).toBeGreaterThan(0.02);
  expect(f.left).toBeNull();
  expect(REST_FRAME.right).toBeNull();
});

test('place keeps the hand as it is when only the place changes', () => {
  const a = place(REST_FRAME, 'right', { shape: flat, at: [-0.1, 0.4, 0.3], forward: [1, 0, 0], thumbSide: [0, 0, 1] });
  const b = place(a, 'right', { at: [-0.1, 0.5, 0.3] });
  expect(b.right).toEqual(a.right);
  close(b.pose[POSE.R_WRIST], [-0.1, 0.5, 0.3], 3);
});

test('buildClip moves between its keys without a jump and makes a valid clip', () => {
  const key = (y: number): Frame => place(REST_FRAME, 'right', { shape: flat, at: [-0.1, y, 0.3] });
  const clip = validateClip(buildClip('NIGHT', [{ ms: 0, frame: key(0.5) }, { ms: 300, frame: key(0.3) }, { ms: 500, frame: key(0.3) }], source));
  const heights = clip.frames.map(f => f.pose[POSE.R_WRIST][1]);
  expect(clip.frames.at(-1)!.t).toBeCloseTo(500, 0);
  expect(heights[0]).toBeCloseTo(0.5, 2);
  expect(heights.at(-1)).toBeCloseTo(0.3, 2);
  expect(Math.max(...heights.slice(1).map((h, i) => Math.abs(h - heights[i])))).toBeLessThan(0.05);
});
