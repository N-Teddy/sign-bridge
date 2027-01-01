export type Lang = 'en' | 'fr';

/** Keys may be written with accents and capitals; they are compared after normalise(). */
export interface LangTable {
  drop: string[];
  phrases: Record<string, string[]>;
  words: Record<string, string>;
}

export interface Lexicon { signs: string[]; en: LangTable; fr: LangTable }

/** `text` is what the caption shows; it is empty on the second and later signs of a phrase. */
export type SignToken =
  | { kind: 'sign'; id: string; text: string }
  | { kind: 'spell'; ids: string[]; text: string }
  /** No sign, and not every letter has a clip: half a word would say something else. */
  | { kind: 'unsigned'; text: string };

const FRENCH_ELISION = /(?<![a-z0-9'])(qu|[jldmtsnc])'(?=[a-z0-9])/g;
const ELIDED = /^(qu|[jldmtsnc])'$/;

export function normalise(text: string, lang: Lang): string[] {
  let s = text
    .toLowerCase()
    .replace(/[’‘ʼ]/g, "'")
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9']+/g, ' ');
  if (lang === 'fr') s = s.replace(FRENCH_ELISION, "$1' ");
  return s
    .split(' ')
    .map(w => {
      if (lang === 'fr' && ELIDED.test(w)) return w;
      const bare = w.replace(/^'+|'+$/g, '');
      return lang === 'en' ? bare.replace(/'s$/, '') : bare;
    })
    .filter(w => w !== '');
}

interface Compiled { drop: Set<string>; phrases: { words: string[]; ids: string[] }[]; words: Map<string, string> }
const compiled = new WeakMap<LangTable, Compiled>();

function compile(table: LangTable, lang: Lang): Compiled {
  let c = compiled.get(table);
  if (!c) {
    const key = (w: string) => normalise(w, lang).join(' ');
    c = {
      drop: new Set(table.drop.map(key)),
      phrases: Object.entries(table.phrases)
        .map(([phrase, ids]) => ({ words: normalise(phrase, lang), ids }))
        .sort((a, b) => b.words.length - a.words.length),
      words: new Map(Object.entries(table.words).map(([w, id]) => [key(w), id])),
    };
    compiled.set(table, c);
  }
  return c;
}

const letterId = (ch: string) => (/[0-9]/.test(ch) ? `NUM-${ch}` : `LETTER-${ch.toUpperCase()}`);

export function textToSigns(
  text: string,
  lang: Lang,
  lexicon: Lexicon,
  available: (id: string) => boolean,
): SignToken[] {
  const table = compile(lexicon[lang], lang);
  const words = normalise(text, lang);
  const out: SignToken[] = [];
  for (let i = 0; i < words.length;) {
    const phrase = table.phrases.find(
      p => p.ids.every(available) && p.words.every((w, k) => w === words[i + k]),
    );
    if (phrase) {
      const said = phrase.words.join(' ').replace(/' /g, "'");
      phrase.ids.forEach((id, k) => out.push({ kind: 'sign', id, text: k === 0 ? said : '' }));
      i += phrase.words.length;
      continue;
    }
    const word = words[i++];
    if (table.drop.has(word)) continue;
    const id = table.words.get(word);
    if (id && available(id)) {
      out.push({ kind: 'sign', id, text: word });
      continue;
    }
    const ids = [...word].filter(ch => ch !== "'").map(letterId);
    if (!ids.length) continue;
    out.push(ids.every(available) ? { kind: 'spell', ids, text: word } : { kind: 'unsigned', text: word });
  }
  return out;
}
