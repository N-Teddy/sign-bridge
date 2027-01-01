import { mkFrame } from '../test-helpers';
import { mirrorFrames, signSpan, signsWithLeft } from './span';
import { POSE, type Frame, type Vec3 } from './types';

/** Wrist heights over time, one frame every 100 ms; a raised hand is also a tracked one. */
function raise(right: number[], left: number[] = right.map(() => 0.04)): Frame[] {
  return right.map((r, i) => {
    const f = mkFrame(i * 100, 0, { right: r > 0.06, left: left[i] > 0.06 });
    f.pose[POSE.R_WRIST] = [-0.2, r, 0];
    f.pose[POSE.L_WRIST] = [0.2, left[i], 0];
    return f;
  });
}

test('signSpan leaves out the arms hanging at rest before and after the sign', () =>
  expect(signSpan(raise([0.04, 0.04, 0.1, 0.5, 0.5, 0.45, 0.1, 0.04]))).toEqual({ startMs: 300, endMs: 500 }));

test('signSpan keeps the low end of a sign that starts at the face', () =>
  expect(signSpan(raise([0.04, 0.45, 0.4, 0.25, 0.25, 0.08, 0.04]))).toEqual({ startMs: 100, endMs: 400 }));

test('signSpan covers both hands', () =>
  expect(signSpan(raise([0.04, 0.3, 0.3, 0.04, 0.04], [0.04, 0.04, 0.3, 0.3, 0.04]))).toEqual({ startMs: 100, endMs: 300 }));

test('signSpan starts when the hand is first tracked', () => {
  const f = raise([0.04, 0.4, 0.4, 0.4, 0.04]);
  f[1].right = null;
  expect(signSpan(f)).toEqual({ startMs: 200, endMs: 300 });
});

test('signSpan finds nothing when no hand is raised', () => expect(signSpan(raise([0.04, 0.05, 0.04]))).toBeNull());

test('signsWithLeft is true only when the right hand stays down', () => {
  // In a two-handed sign the left hand may move further, for a right-handed signer too.
  expect(signsWithLeft(raise([0.04, 0.3, 0.3, 0.04], [0.04, 0.4, 0.2, 0.4]))).toBe(false);
  expect(signsWithLeft(raise([0.04, 0.04, 0.04], [0.04, 0.4, 0.3]))).toBe(true);
  expect(signsWithLeft(raise([0.04, 0.4, 0.3]))).toBe(false);
});

test('mirrorFrames swaps the sides', () => {
  const f = mkFrame(0, 0, { left: true });
  f.left = f.left!.map((_, i): Vec3 => [i * 0.01, 1, 2]);
  f.pose[POSE.NOSE] = [0.1, 0.6, 0];
  f.pose[POSE.L_WRIST] = [0.3, 0.4, 0.5];
  const [m] = mirrorFrames([f]);
  expect(m.pose[POSE.R_WRIST]).toEqual([-0.3, 0.4, 0.5]);
  expect(m.pose[POSE.NOSE]).toEqual([-0.1, 0.6, 0]);
  expect(m.left).toBeNull();
  expect(m.right![3]).toEqual([-0.03, 1, 2]);
  expect(mirrorFrames([m])).toEqual([f]);
});

test('signSpan leaves out the quick way up and down, but keeps a slower movement of the sign itself', () => {
  // 33 ms frames: up at 0.9 m/s, a slow lift of 0.3 m/s that belongs to the sign, down at 0.9 m/s
  const heights = [0.04, 0.04, 0.16, 0.19, 0.22, 0.25, 0.28, 0.29, 0.3, 0.31, 0.31, 0.28, 0.25, 0.22, 0.19, 0.04];
  const frames = raise(heights).map((f, i) => ({ ...f, t: i * 33 }));
  expect(signSpan(frames)).toEqual({ startMs: 6 * 33, endMs: 10 * 33 });
});

test('signSpan removes only a short piece, so a sign made of one big quick lift survives', () => {
  const heights = [0.04, ...Array.from({ length: 20 }, (_, i) => 0.24 + i * 0.05), 0.04];
  const { startMs, endMs } = signSpan(raise(heights).map((f, i) => ({ ...f, t: i * 33 })))!;
  expect(endMs - startMs).toBeGreaterThan(250);
});
