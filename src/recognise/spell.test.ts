import { readFileSync } from 'node:fs';
import type { Clip, Frame } from '../clip/types';
import { mkFrame } from '../test-helpers';
import { createSpeller, letterExamples } from './spell';

const clip = (id: string) => JSON.parse(readFileSync(`public/signs/${id}.json`, 'utf8')) as Clip;
const LETTERS = ['A', 'B', 'D', 'E', 'L', 'O', 'T', 'V', 'W', 'Y'];
const examples = letterExamples(LETTERS.map(l => clip(`LETTER-${l}`)));
const middle = (id: string) => { const { frames } = clip(id); return frames[Math.floor(frames.length / 2)]; };
/** The hand held still in each shape in turn, one picture every 100 ms. */
function spell(shapes: (Frame | null)[], pictures = 8): string {
  const speller = createSpeller(examples);
  let t = 0, out = '';
  for (const shape of shapes) for (let i = 0; i < pictures; i++, t += 100) {
    out += speller.push({ ...(shape ?? mkFrame(0, 0)), t }) ?? '';
  }
  return out;
}

test('letters held one after another spell a word, each written once', () =>
  expect(spell(['L', 'A', 'B'].map(l => middle(`LETTER-${l}`)))).toBe('LAB'));

test('a double letter needs the hand to go away in between', () =>
  expect(spell([middle('LETTER-A'), null, middle('LETTER-A')])).toBe('AA'));

test('a shape passed through quickly is not a letter', () => expect(spell([middle('LETTER-V')], 3)).toBe(''));

test('a hand that looks like no letter writes nothing', () => {
  const odd = structuredClone(middle('LETTER-A'));
  odd.right = odd.right!.map((p, i) => [p[2] * (i % 3), -p[1] * 1.5, p[0] * (i % 2)]);
  expect(spell([odd])).toBe('');
});
