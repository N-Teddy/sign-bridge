import { mkClip, mkFrame } from '../test-helpers';
import { clipDuration, fillHandGaps, lerpFrame, resampleFrames, roundClip, sampleClip, smoothFrames, trimClip } from './process';
import { REST_FRAME } from './rest';

test('lerpFrame is halfway at 0.5', () =>
  expect(lerpFrame(mkFrame(0, 0), mkFrame(100, 2), 0.5).pose[0][0]).toBeCloseTo(1));

test('lerpFrame copies the only hand present', () =>
  expect(lerpFrame(mkFrame(0, 0), mkFrame(100, 2, { left: true }), 0.5).left![1][0]).toBe(2));

test('sampleClip interpolates and clamps', () => {
  const c = mkClip([mkFrame(0, 0), mkFrame(100, 10)]);
  expect(clipDuration(c)).toBe(100);
  expect(sampleClip(c, 25).pose[0][0]).toBeCloseTo(2.5);
  expect(sampleClip(c, -5).pose[0][0]).toBe(0);
  expect(sampleClip(c, 999).pose[0][0]).toBe(10);
});

test('resampleFrames gives uniform times from zero', () => {
  const out = resampleFrames([mkFrame(40, 0), mkFrame(90, 5), mkFrame(240, 20)], 10);
  expect(out.map(f => f.t)).toEqual([0, 100, 200]);
  expect(out[1].pose[0][0]).toBeCloseTo(10);
});

test('fillHandGaps fills short gaps only', () => {
  const H = { left: true };
  const short = [mkFrame(0, 0, H), mkFrame(1, 0), mkFrame(2, 4, H)];
  expect(fillHandGaps(short)[1].left![1][0]).toBeCloseTo(2);
  const long = [mkFrame(0, 0, H), ...[1, 2, 3, 4, 5, 6].map(t => mkFrame(t, 0)), mkFrame(7, 4, H)];
  expect(fillHandGaps(long)[3].left).toBeNull();
  expect(fillHandGaps([mkFrame(0, 0), mkFrame(1, 1, H)])[0].left).toBeNull();
});

test('smoothFrames averages neighbours and keeps null hands', () => {
  const out = smoothFrames([mkFrame(0, 0), mkFrame(1, 3), mkFrame(2, 0)]);
  expect(out[1].pose[0][0]).toBeCloseTo(1);
  expect(out[1].left).toBeNull();
});

test('smoothFrames leaves a missing hand out of its neighbours', () => {
  const out = smoothFrames([mkFrame(0, 2, { left: true }), mkFrame(1, 4, { left: true }), mkFrame(2, 9)]);
  expect(out[1].left![1][0]).toBeCloseTo(3);
  expect(out[2].left).toBeNull();
});

test('trimClip rebases time and refuses an empty result', () => {
  const c = mkClip([0, 100, 200, 300].map(t => mkFrame(t, t)));
  expect(trimClip(c, 100, 200).frames.map(f => f.t)).toEqual([0, 100]);
  expect(() => trimClip(c, 250, 260)).toThrow();
});

test('roundClip shortens numbers without touching its input', () => {
  const c = mkClip([mkFrame(0, 0.123456), mkFrame(33, 1)]);
  expect(roundClip(c).frames[0].pose[0][0]).toBe(0.1235);
  expect(c.frames[0].pose[0][0]).toBe(0.123456);
});

test('interpolating the rest pose gives finite numbers', () =>
  expect(lerpFrame(REST_FRAME, REST_FRAME, 0.3).pose.flat().every(Number.isFinite)).toBe(true));
