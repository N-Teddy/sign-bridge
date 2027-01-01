import { languageOf } from './which-language';

test.each([
  ['hello my name is Sarah', 'en'], ['where is the bathroom', 'en'], ['thanks', 'en'],
  ['bonjour Où est la salle de réunion', 'fr'], ['merci beaucoup à demain', 'fr'], ["Je m'appelle Paul", 'fr'],
  // What the French listener wrote when it heard English.
  ['my name is Cera nice to me you', 'en'],
] as const)('%s is %s whatever the button says', (text, lang) => {
  expect(languageOf(text, 'en')).toBe(lang);
  expect(languageOf(text, 'fr')).toBe(lang);
});

test.each(['Teddy', 'Yaoundé', 'table', ''])('"%s" could be either, so the button decides', text => {
  expect(languageOf(text, 'en')).toBe('en');
  expect(languageOf(text, 'fr')).toBe('fr');
});
