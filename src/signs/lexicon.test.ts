import lexicon from '../../public/signs/lexicon.json';
import { normalise, type Lexicon } from './text-to-signs';

const lex = lexicon as Lexicon;

test('the lexicon is complete and consistent', () => {
  expect(lex.signs).toHaveLength(50);
  expect(new Set(lex.signs).size).toBe(50);
  for (const lang of ['en', 'fr'] as const) {
    const used = [...Object.values(lex[lang].words), ...Object.values(lex[lang].phrases).flat()];
    expect(used.filter(id => !lex.signs.includes(id))).toEqual([]);
    expect(lex.signs.filter(id => !used.includes(id))).toEqual([]);
  }
});

test('every word entry can actually be reached from typed text', () => {
  for (const lang of ['en', 'fr'] as const) {
    expect(Object.keys(lex[lang].words).filter(w => normalise(w, lang).length !== 1)).toEqual([]);
  }
});
