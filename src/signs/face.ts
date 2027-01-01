import { normalise, textToSigns, type Lang, type Lexicon, type SignToken } from './text-to-signs';

/** What the face and head do during a sign; every value is between 0 and 1. */
export interface Face {
  smile: number;
  sad: number;
  browsUp: number;
  browsDown: number;
  nod: number;
  shake: number;
  /** The head leans toward the other person. */
  lean: number;
}

export const NEUTRAL_FACE: Face = { smile: 0, sad: 0, browsUp: 0, browsDown: 0, nod: 0, shake: 0, lean: 0 };

/** In ASL the face is grammar: these questions lower the brows, yes-or-no questions raise them. */
const OPEN_QUESTION: Partial<Face> = { browsDown: 0.9, lean: 0.6 };
const YES_NO_QUESTION: Partial<Face> = { browsUp: 0.9, lean: 0.6 };
const QUESTION_SIGNS = new Set(['WHAT', 'WHO', 'WHERE', 'HOW']);
/** "When" also joins two statements, so the words around it decide. */
const WHEN_QUESTION: Record<Lang, RegExp> = {
  en: /\bwhen (is|are|was|were|do|does|did|will|can)\b/,
  fr: /\bquand (est|sont|a|as|avez|va|vas|allez|peut|peux|pouvez)\b|\bc' est quand\b/,
};
const ASKS_YES_NO: Record<Lang, RegExp> = {
  en: /^(is|are|am|was|were|do|does|did|can|could|will|would|have|has|may|should)\b/,
  fr: /\best ce qu(e|')|^(peux|pouvez|veux|voulez|as|avez|es|etes) (tu|vous)\b/,
};
const SIGN_FACES: Record<string, Partial<Face>> = {
  HELLO: { smile: 0.9 }, GOODBYE: { smile: 0.8 }, WELCOME: { smile: 0.9 }, 'THANK-YOU': { smile: 0.8 },
  NICE: { smile: 0.7 }, GOOD: { smile: 0.6 }, FRIEND: { smile: 0.6 }, PLEASE: { smile: 0.3 },
  SORRY: { sad: 0.9 }, YES: { nod: 1 }, NO: { shake: 1 },
};

/** Turns text into signs, one sentence at a time, each with the face that belongs to it. */
export function sentencesToSigns(
  text: string, lang: Lang, lexicon: Lexicon, available: (id: string) => boolean,
): { token: SignToken; face: Face }[] {
  return (text.match(/[^.!?]+[.!?]*/g) ?? []).flatMap(sentence => {
    const signs = textToSigns(sentence, lang, lexicon, available);
    const words = normalise(sentence, lang).join(' ');
    const asked = sentence.includes('?');
    const has = (test: (id: string) => boolean) => signs.some(s => s.kind === 'sign' && test(s.id));
    const open = has(id => QUESTION_SIGNS.has(id))
      || (has(id => id === 'WHEN') && (asked || WHEN_QUESTION[lang].test(words)));
    const mood = open ? OPEN_QUESTION : asked || ASKS_YES_NO[lang].test(words) ? YES_NO_QUESTION : {};
    let negative = false;
    return signs.map(token => {
      const id = token.kind === 'sign' ? token.id : '';
      negative ||= id === 'NOT';
      return { token, face: { ...NEUTRAL_FACE, ...SIGN_FACES[id], ...(negative && { shake: 1 }), ...mood } };
    });
  });
}
