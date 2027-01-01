import { REST_FRAME } from '../clip/rest';
import type { Clip, Frame } from '../clip/types';
import type { Figure } from '../figure/types';
import { mkClip, mkFrame } from '../test-helpers';
import { NEUTRAL_FACE } from './face';
import { ClipPlayer } from './player';

const fake = () => {
  const seen: Frame[] = [];
  return { seen, object: null!, applyFrame: (f: Frame) => { seen.push(f); }, dispose() {} } satisfies Figure & { seen: Frame[] };
};
const last = (f: { seen: Frame[] }) => f.seen[f.seen.length - 1];
const c = (x0: number, x1: number): Clip => mkClip([mkFrame(0, x0), mkFrame(100, x1)]);

test('plays a clip after blending in from rest', () => {
  const f = fake(), p = new ClipPlayer(f);
  p.enqueue({ clip: c(1, 2), tokenIndex: 0 });
  p.update(100);
  expect(last(f).pose[0][0]).toBeCloseTo((REST_FRAME.pose[0][0] + 1) / 2);
  p.update(100);
  p.update(50);
  expect(last(f).pose[0][0]).toBeCloseTo(1.5);
});

test('announces each item once, in order', () => {
  const p = new ClipPlayer(fake()), started: number[] = [];
  p.onStart = i => started.push(i);
  p.enqueue({ clip: c(0, 1), tokenIndex: 0 });
  p.enqueue({ clip: c(1, 2), tokenIndex: 1 });
  for (let i = 0; i < 100; i++) p.update(10);
  expect(started).toEqual([0, 1]);
  expect(p.pending).toBe(0);
});

test('returns to rest and reports idle once', () => {
  const f = fake(), p = new ClipPlayer(f);
  let idle = 0;
  p.onIdle = () => idle++;
  p.enqueue({ clip: c(1, 1), tokenIndex: 0 });
  for (let i = 0; i < 200; i++) p.update(10);
  expect(last(f).pose).toEqual(REST_FRAME.pose);
  expect(idle).toBe(1);
});

test('holds the last pose for a moment before resting', () => {
  const f = fake(), p = new ClipPlayer(f);
  p.enqueue({ clip: c(1, 2), tokenIndex: 0 });
  p.update(200 + 100 + 300);
  expect(last(f).pose[0][0]).toBeCloseTo(2);
});

test('a sign that arrives while returning to rest blends on from there', () => {
  const f = fake(), p = new ClipPlayer(f);
  p.enqueue({ clip: c(1, 1), tokenIndex: 0 });
  p.update(200 + 100 + 600 + 100);
  const before = last(f).pose[0][0];
  p.enqueue({ clip: c(5, 5), tokenIndex: 1 });
  p.update(1);
  expect(Math.abs(last(f).pose[0][0] - before)).toBeLessThan(0.1);
});

test('runs faster with a long queue', () => {
  const p = new ClipPlayer(fake());
  for (let i = 0; i < 10; i++) p.enqueue({ clip: c(0, 1), tokenIndex: i });
  p.update(210);
  expect(p.pending).toBe(9);
});

test('clear empties the queue, blends to rest and reports idle', () => {
  const f = fake(), p = new ClipPlayer(f);
  let idle = 0;
  p.onIdle = () => idle++;
  p.enqueue({ clip: c(1, 1), tokenIndex: 0 });
  p.enqueue({ clip: c(0, 1), tokenIndex: 1 });
  p.update(250);
  p.clear();
  expect(p.pending).toBe(0);
  p.update(100);
  expect(last(f).pose[0][0]).toBeGreaterThan(0);
  p.update(150);
  expect(last(f).pose).toEqual(REST_FRAME.pose);
  expect(idle).toBe(1);
});

test('the face of a sign starts with it and ends at rest', () => {
  const faces: unknown[] = [];
  const f = { ...fake(), setFace: (x: unknown) => { faces.push(x); } };
  const p = new ClipPlayer(f);
  const smiling = { ...NEUTRAL_FACE, smile: 1 };
  p.enqueue({ clip: c(0, 1), tokenIndex: 0, face: smiling });
  p.update(10);
  expect(faces).toEqual([smiling]);
  for (let i = 0; i < 200; i++) p.update(10);
  expect(faces).toEqual([smiling, NEUTRAL_FACE]);
});

test('clearing ends the face too', () => {
  const faces: unknown[] = [];
  const p = new ClipPlayer({ ...fake(), setFace: (x: unknown) => { faces.push(x); } });
  p.enqueue({ clip: c(0, 1), tokenIndex: 0, face: { ...NEUTRAL_FACE, sad: 1 } });
  p.update(10);
  p.clear();
  expect(faces.at(-1)).toEqual(NEUTRAL_FACE);
});
