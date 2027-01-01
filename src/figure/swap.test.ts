import { Object3D } from 'three';
import type { Frame } from '../clip/types';
import { NEUTRAL_FACE } from '../signs/face';
import { mkFrame } from '../test-helpers';
import { createSwapFigure } from './swap';

const fake = () => {
  const seen: Frame[] = [];
  return { object: new Object3D(), seen, disposed: 0, applyFrame(f: Frame) { seen.push(f); }, dispose() { this.disposed++; } };
};

test('the second figure takes over in the pose of the first', () => {
  const a = fake(), b = fake();
  const figure = createSwapFigure(a);
  const first = mkFrame(0, 1), second = mkFrame(33, 2);
  figure.applyFrame(first);
  figure.use(b);
  expect(figure.object.children).toEqual([b.object]);
  expect(a.disposed).toBe(1);
  expect(b.seen).toEqual([first]);
  figure.applyFrame(second);
  expect(a.seen).toEqual([first]);
  expect(b.seen).toEqual([first, second]);
});

test('a figure that has not moved yet can be replaced', () => {
  const a = fake(), b = fake();
  const figure = createSwapFigure(a);
  expect(figure.object.children).toEqual([a.object]);
  figure.use(b);
  expect(b.seen).toEqual([]);
});

test('the face and the passing of time reach whichever figure is there', () => {
  const calls: unknown[] = [];
  const b = { ...fake(), setFace: (x: unknown) => { calls.push(x); }, update: (ms: number) => { calls.push(ms); } };
  const figure = createSwapFigure(fake());
  const smiling = { ...NEUTRAL_FACE, smile: 1 };
  figure.setFace!(smiling);
  figure.update!(16);
  figure.use(b);
  figure.update!(17);
  expect(calls).toEqual([smiling, 17]);
});
