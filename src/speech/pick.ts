import type { Lang } from '../signs/text-to-signs';
import { englishLead, languageOf } from './which-language';

/** Quiet for this long after the last result: nothing more is coming about that sentence. */
const SETTLE_MS = 600;
/** ...and this long when a listener is still in the middle of something. */
const UNFINISHED_MS = 3000;
/** How many more of its own words a listener needs to be believed before the other one is done. */
const CLEAR_LEAD = 2;
const CLEAR_ALONE = 3;

interface Heard { finals: string; interim: string }
const nothing = (): Record<Lang, Heard> => ({ en: { finals: '', interim: '' }, fr: { finals: '', interim: '' } });
const other = (lang: Lang): Lang => (lang === 'en' ? 'fr' : 'en');

/**
 * An English and a French listener hear the same voice, and each writes down
 * something. This keeps what makes sense in the language of its listener.
 */
export function createPicker(out: { onText(text: string, lang: Lang): void; onInterim(text: string): void }) {
  let heard = nothing();
  let winner: Lang | null = null;
  let preferred: Lang = 'en';
  let timer: ReturnType<typeof setTimeout> | undefined;

  const all = (lang: Lang) => heard[lang].finals + heard[lang].interim;
  /** How well the words fit the language that this listener writes. */
  const sense = (lang: Lang) => englishLead(all(lang)) * (lang === 'en' ? 1 : -1);
  const better = (): Lang => {
    if (!all('en') || !all('fr')) return all('en') ? 'en' : 'fr';
    const [en, fr] = [sense('en'), sense('fr')];
    return en === fr ? preferred : en > fr ? 'en' : 'fr';
  };
  const say = (lang: Lang) => {
    winner = lang;
    out.onText(heard[lang].finals, languageOf(heard[lang].finals, all(other(lang)) ? lang : preferred));
  };
  const clear = () => {
    clearTimeout(timer);
    heard = nothing();
    winner = null;
  };
  const finish = () => {
    if (!winner) {
      const best = better();
      const source = heard[best].finals ? best : other(best);
      if (heard[source].finals) say(source);
    }
    clear();
  };

  return {
    push(from: Lang, text: string, isFinal: boolean) {
      if (isFinal) {
        heard[from].finals += text;
        heard[from].interim = '';
        if (winner === from) out.onText(text, languageOf(text, from));
        else if (!winner) {
          const against = all(other(from));
          if (sense(from) >= (against ? Math.max(0, sense(other(from))) + CLEAR_LEAD : CLEAR_ALONE)) say(from);
        }
      } else {
        heard[from].interim = text;
        out.onInterim(all(winner ?? better()));
      }
      clearTimeout(timer);
      timer = setTimeout(finish, heard.en.interim || heard.fr.interim ? UNFINISHED_MS : SETTLE_MS);
    },
    setLang(lang: Lang) { preferred = lang; },
    clear,
  };
}
