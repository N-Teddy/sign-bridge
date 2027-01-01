import { createPicker } from './pick';
import type { Lang } from '../signs/text-to-signs';

let said: [string, Lang][];
let shown: string[];
let picker: ReturnType<typeof createPicker>;
beforeEach(() => {
  vi.useFakeTimers();
  said = [];
  shown = [];
  picker = createPicker({ onText: (text, lang) => said.push([text.trim(), lang]), onInterim: text => shown.push(text.trim()) });
});
afterEach(() => { vi.useRealTimers(); });

/** The results Chrome gave for a recording that goes from English to French and back, with its times in seconds. */
const HEARD: [number, Lang, string, boolean][] = [
  [7.0, 'fr', 'my name Isra', false], [8.4, 'fr', 'my name Isra nice to', false],
  [9.1, 'en', 'hello my name is Sarah', true], [10.7, 'en', ' nice to meet you', true],
  [10.9, 'fr', 'my name is Cera nice to me you', true],
  [12.4, 'fr', ' bonjour', false], [13.8, 'fr', ' bonjour est la salle de', false],
  [15.9, 'en', ' will', true], [16.4, 'fr', ' bonjour Où est la salle de réunion', true],
  [20.3, 'en', ' where is the bathroom', true],
  [22.6, 'fr', ' merci', false], [25.2, 'en', ' Mexico', true], [25.7, 'fr', ' merci beaucoup à demain', true],
];

test('each sentence is taken from the listener that understood it', () => {
  let now = 0;
  for (const [at, from, text, final] of HEARD) {
    vi.advanceTimersByTime(at * 1000 - now);
    now = at * 1000;
    picker.push(from, text, final);
  }
  vi.advanceTimersByTime(5000);
  expect(said).toEqual([
    ['hello my name is Sarah', 'en'], ['nice to meet you', 'en'], ['bonjour Où est la salle de réunion', 'fr'],
    ['where is the bathroom', 'en'], ['merci beaucoup à demain', 'fr'],
  ]);
});

test('a clear sentence does not wait for the other listener', () => {
  picker.push('en', 'where is the bathroom', true);
  expect(said).toEqual([['where is the bathroom', 'en']]);
});

test('a name that fits both languages goes to the language of the button, once', () => {
  picker.setLang('fr');
  picker.push('en', 'Teddy', true);
  picker.push('fr', 'Teddy', true);
  vi.advanceTimersByTime(5000);
  expect(said).toEqual([['Teddy', 'fr']]);
});

test('English written down by the French listener is still English', () => {
  picker.push('fr', 'my name is Cera nice to me you', true);
  vi.advanceTimersByTime(5000);
  expect(said).toEqual([['my name is Cera nice to me you', 'en']]);
});

test('the words shown while somebody speaks come from the better listener', () => {
  picker.push('en', 'will', false);
  picker.push('fr', 'bonjour où est', false);
  picker.push('en', 'will sell', false);
  expect(shown).toEqual(['will', 'bonjour où est', 'bonjour où est']);
});

test('a listener that never finishes does not hold up the next sentence', () => {
  picker.push('fr', 'euh', false);
  vi.advanceTimersByTime(5000);
  picker.push('fr', 'merci beaucoup', true);
  vi.advanceTimersByTime(5000);
  expect(said).toEqual([['merci beaucoup', 'fr']]);
});

test('clearing forgets what is waiting', () => {
  picker.push('en', 'hello', true);
  picker.clear();
  vi.advanceTimersByTime(5000);
  expect(said).toEqual([]);
});
