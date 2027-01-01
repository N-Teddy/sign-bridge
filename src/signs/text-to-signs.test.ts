import lexicon from '../../public/signs/lexicon.json';
import { normalise, textToSigns, type Lexicon, type SignToken } from './text-to-signs';

const lex = lexicon as Lexicon;
const all = () => true;
const ids = (tokens: SignToken[]) =>
  tokens.flatMap(x => x.kind === 'unsigned' ? [] : (x.kind === 'sign' ? x.id : x.ids.map(i => i.replace(/^(LETTER|NUM)-/, '')).join('')));

test('normalise splits French elisions and drops English possessives', () => {
  expect(normalise('J’ai l’été, qu’il', 'fr')).toEqual(["j'", 'ai', "l'", 'ete', "qu'", 'il']);
  expect(normalise("Teddy's ROOM", 'en')).toEqual(['teddy', 'room']);
});

test('English sentence', () =>
  expect(ids(textToSigns('Hello, my name is Teddy', 'en', lex, all))).toEqual(['HELLO', 'MY', 'NAME', 'TEDDY']));

test('French sentence', () =>
  expect(ids(textToSigns('Bonjour, je m’appelle Teddy', 'fr', lex, all))).toEqual(['HELLO', 'MY', 'NAME', 'TEDDY']));

test('drops small words', () => {
  expect(ids(textToSigns('Where is the meeting room?', 'en', lex, all))).toEqual(['WHERE', 'MEETING', 'ROOM']);
  expect(ids(textToSigns('Où est la salle de réunion ?', 'fr', lex, all))).toEqual(['WHERE', 'MEETING', 'ROOM']);
  expect(ids(textToSigns('Où sont les toilettes ?', 'fr', lex, all))).toEqual(['WHERE', 'BATHROOM']);
});

test('word forms and accents', () => {
  expect(ids(textToSigns('I am learning to sign', 'en', lex, all))).toEqual(['ME', 'LEARN', 'SIGN']);
  expect(ids(textToSigns('S’il vous plaît', 'fr', lex, all))).toEqual(['PLEASE']);
  expect(ids(textToSigns("s'il vous plait", 'fr', lex, all))).toEqual(['PLEASE']);
});

test('English contractions are signed, not spelled', () => {
  expect(ids(textToSigns("I'm deaf", 'en', lex, all))).toEqual(['ME', 'DEAF']);
  expect(ids(textToSigns("I don't understand", 'en', lex, all))).toEqual(['ME', 'NOT', 'UNDERSTAND']);
  expect(ids(textToSigns("What's your name?", 'en', lex, all))).toEqual(['WHAT', 'YOUR', 'NAME']);
});

test('numbers are spelled digit by digit', () =>
  expect(textToSigns('Room 15', 'en', lex, all)[1]).toEqual({ kind: 'spell', ids: ['NUM-1', 'NUM-5'], text: '15' }));

test('nothing to sign', () => {
  expect(textToSigns('', 'en', lex, all)).toEqual([]);
  expect(textToSigns(' ?! 🙂 ', 'en', lex, all)).toEqual([]);
});

test('accented and unknown words are spelled with plain letters', () => {
  expect(ids(textToSigns('Noël', 'fr', lex, all))).toEqual(['NOEL']);
  expect(ids(textToSigns('constructor', 'en', lex, all))).toEqual(['CONSTRUCTOR']);
});

test('a sign with no clip is spelled instead', () => {
  const t = textToSigns('hello', 'en', lex, id => id !== 'HELLO');
  expect(t).toHaveLength(1);
  expect(t[0].kind).toBe('spell');
  expect(t[0].text).toBe('hello');
});

test('a phrase with a missing clip falls back to its words', () =>
  expect(ids(textToSigns('thank you Ben', 'en', lex, id => id !== 'THANK-YOU'))).toEqual(['THANK', 'YOU', 'BEN']));

test('hyphenated French questions are read word by word', () => {
  expect(ids(textToSigns('Voulez-vous de l’aide ?', 'fr', lex, all))).toEqual(['WANT', 'YOU', 'HELP']);
  expect(ids(textToSigns('Qu’est-ce que c’est ?', 'fr', lex, all))).toEqual(['WHAT']);
  expect(ids(textToSigns('Bon après-midi', 'fr', lex, all))).toEqual(['GOOD', 'AFTERNOON']);
});

test('a phrase of two signs carries its text on the first token only', () =>
  expect(textToSigns('my name is', 'en', lex, all).map(t => t.text)).toEqual(['my name is', '']));

test('a word that cannot be spelled in full is reported as unsigned, never half spelled', () => {
  const t = textToSigns('hello zed Ben', 'en', lex, id => id !== 'LETTER-Z');
  expect(t.map(x => x.kind)).toEqual(['sign', 'unsigned', 'spell']);
  expect(t[1]).toEqual({ kind: 'unsigned', text: 'zed' });
});
