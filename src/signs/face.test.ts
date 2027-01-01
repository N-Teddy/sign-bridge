import lexicon from '../../public/signs/lexicon.json';
import { NEUTRAL_FACE, sentencesToSigns } from './face';
import type { Lang, Lexicon } from './text-to-signs';

const run = (text: string, lang: Lang = 'en') => sentencesToSigns(text, lang, lexicon as Lexicon, () => true);
const faceOf = (text: string, sign: string, lang: Lang = 'en') =>
  run(text, lang).find(({ token }) => token.kind === 'sign' && token.id === sign)!.face;

test('the signs are the same as without a face, over several sentences', () =>
  expect(run('Hello. What is your name?').map(({ token }) => token.text)).toEqual(['hello', 'what', 'your', 'name']));

test('the brows go down over a who, what or where question, and only there', () => {
  expect(faceOf('Hello. What is your name?', 'NAME').browsDown).toBeGreaterThan(0.5);
  expect(faceOf('Hello. What is your name?', 'HELLO').browsDown).toBe(0);
  expect(faceOf('où est la salle de réunion', 'ROOM', 'fr').browsDown).toBeGreaterThan(0.5);
});

test('"when" in a statement is not a question', () => {
  expect(faceOf('I learn when I work', 'WORK').browsDown).toBe(0);
  expect(faceOf('when is the meeting', 'MEETING').browsDown).toBeGreaterThan(0.5);
  expect(faceOf('Quand est la réunion ?', 'MEETING', 'fr').browsDown).toBeGreaterThan(0.5);
});

test('the brows go up over a yes-or-no question, with or without a question mark', () => {
  expect(faceOf('You are deaf?', 'DEAF').browsUp).toBeGreaterThan(0.5);
  expect(faceOf('are you deaf', 'DEAF').browsUp).toBeGreaterThan(0.5);
  expect(faceOf('est-ce que tu comprends', 'UNDERSTAND', 'fr').browsUp).toBeGreaterThan(0.5);
  expect(faceOf('You are deaf', 'DEAF').browsUp).toBe(0);
});

test('the head shakes from "not" to the end of the sentence', () => {
  expect(faceOf("I don't understand. Help me.", 'ME').shake).toBe(0);
  expect(faceOf("I don't understand. Help me.", 'NOT').shake).toBe(1);
  expect(faceOf("I don't understand. Help me.", 'UNDERSTAND').shake).toBe(1);
  expect(faceOf("I don't understand. Help me.", 'HELP').shake).toBe(0);
});

test('yes nods, hello smiles and sorry is sad', () => {
  expect(faceOf('yes', 'YES').nod).toBe(1);
  expect(faceOf('hello', 'HELLO').smile).toBeGreaterThan(0.5);
  expect(faceOf('sorry', 'SORRY').sad).toBeGreaterThan(0.5);
  expect(faceOf('work', 'WORK')).toEqual(NEUTRAL_FACE);
});
