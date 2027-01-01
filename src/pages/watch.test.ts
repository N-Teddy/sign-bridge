import type { Match } from '../recognise/match';
import { createWatchController, SIGN_WORDS, type WatchView } from './watch';
import lexicon from '../../public/signs/lexicon.json';

const ranked = (...ids: string[]): Match[] => ids.map((id, i) => ({ id, distance: 0.3 + i * 0.1 }));
let view: WatchView;
let ctl: ReturnType<typeof createWatchController>;
beforeEach(() => { ctl = createWatchController(v => { view = v; }); });

test('recognised signs become words, with the next best ones to choose from', () => {
  ctl.sign(ranked('HELLO', 'GOODBYE', 'DEAF', 'WHO'));
  ctl.sign(ranked('MY', 'PLEASE', 'SORRY'));
  expect(view.text).toBe('hello my');
  expect(view.choices).toEqual([{ id: 'PLEASE', word: 'please' }, { id: 'SORRY', word: 'sorry' }]);
});

test('choosing another word replaces the last one, and the old one can be chosen back', () => {
  ctl.sign(ranked('HELLO', 'GOODBYE', 'DEAF'));
  ctl.choose('GOODBYE');
  expect(view.text).toBe('goodbye');
  expect(view.choices.map(c => c.id)).toEqual(['HELLO', 'DEAF']);
});

test('a sign that looks like none of the known ones is not guessed', () => {
  ctl.sign([{ id: 'HELLO', distance: 99 }, { id: 'YES', distance: 99.1 }]);
  expect(view.text).toBe('');
  expect(view.unsure).toBe(true);
  ctl.sign(ranked('YES', 'NO'));
  expect(view.unsure).toBe(false);
});

test('letters join into one word, and a sign starts the next word', () => {
  ctl.sign(ranked('NAME'));
  for (const l of 'TED') ctl.letter(l);
  ctl.sign(ranked('YES'));
  expect(view.text).toBe('name Ted yes');
});

test('the words follow the chosen language', () => {
  ctl.sign(ranked('THANK-YOU'));
  ctl.setLang('fr');
  expect(view.text).toBe('merci');
});

test('undo takes back one word or letter, clear takes back everything', () => {
  ctl.sign(ranked('HELLO', 'YES'));
  ctl.letter('A');
  ctl.letter('B');
  ctl.undo();
  expect(view.text).toBe('hello A');
  ctl.undo();
  ctl.undo();
  ctl.undo();
  expect(view.text).toBe('');
  expect(view.choices).toEqual([]);
  ctl.sign(ranked('YES'));
  ctl.clear();
  expect(view.text).toBe('');
});

test('every sign has a word in both languages', () => {
  for (const lang of ['en', 'fr'] as const) {
    expect(lexicon.signs.filter(id => !SIGN_WORDS[lang][id])).toEqual([]);
  }
});
