import { NEUTRAL_FACE } from '../signs/face';
import { createExpression } from './expression';

const run = (e: ReturnType<typeof createExpression>, ms: number) => {
  const seen = [];
  for (let t = 0; t < ms; t += 16) seen.push(e.update(16));
  return seen;
};

test('the face changes smoothly and arrives', () => {
  const e = createExpression(() => 0.5);
  e.set({ ...NEUTRAL_FACE, smile: 1 });
  const seen = run(e, 1000).map(x => x.smile);
  expect(seen[0]).toBeLessThan(0.3);
  expect(seen.at(-1)).toBeGreaterThan(0.98);
  expect(Math.max(...seen.slice(1).map((v, i) => v - seen[i]))).toBeLessThan(0.3);
});

test('shaking turns the head both ways, and stops in the middle', () => {
  const e = createExpression(() => 0.5);
  e.set({ ...NEUTRAL_FACE, shake: 1 });
  const turns = run(e, 1500).map(x => x.yaw);
  expect(Math.max(...turns)).toBeGreaterThan(0.1);
  expect(Math.min(...turns)).toBeLessThan(-0.1);
  e.set(NEUTRAL_FACE);
  expect(Math.abs(run(e, 1500).at(-1)!.yaw)).toBeLessThan(0.01);
});

test('it blinks every few seconds, briefly, also when nothing is signed', () => {
  const blinks = run(createExpression(() => 0.5), 12_000).map(x => x.blink);
  const starts = blinks.filter((v, i) => v > 0 && !(blinks[i - 1] > 0)).length;
  expect(starts).toBeGreaterThanOrEqual(2);
  expect(starts).toBeLessThanOrEqual(6);
  expect(blinks.filter(v => v > 0).length * 16 / starts).toBeLessThan(250);
  expect(Math.max(...blinks)).toBeGreaterThan(0.9);
});
