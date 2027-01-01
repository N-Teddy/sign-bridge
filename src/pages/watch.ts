import type { Match } from '../recognise/match';
import type { Lang } from '../signs/text-to-signs';

/** How a recognised sign is written. */
export const SIGN_WORDS: Record<Lang, Record<string, string>> = {
  en: {
    HELLO: 'hello', GOODBYE: 'goodbye', GOOD: 'good', MORNING: 'morning', AFTERNOON: 'afternoon', NIGHT: 'night',
    'THANK-YOU': 'thank you', PLEASE: 'please', SORRY: 'sorry', YES: 'yes', NO: 'no', WELCOME: 'welcome', ME: 'I',
    YOU: 'you', MY: 'my', YOUR: 'your', NAME: 'name', WHAT: 'what', WHO: 'who', WORK: 'work', FRIEND: 'friend',
    MEET: 'meet', NICE: 'nice', DEAF: 'deaf', HEARING: 'hearing', SIGN: 'sign', LEARN: 'learn',
    UNDERSTAND: 'understand', NOT: 'not', WHERE: 'where', HELP: 'help', NEED: 'need', WANT: 'want', ROOM: 'room',
    MEETING: 'meeting', BATHROOM: 'bathroom', OFFICE: 'office', HERE: 'here', THERE: 'there', LEFT: 'left',
    RIGHT: 'right', GO: 'go', COME: 'come', WAIT: 'wait', AGAIN: 'again', SLOW: 'slow', HOW: 'how', WHEN: 'when',
    TODAY: 'today', TOMORROW: 'tomorrow',
  },
  fr: {
    HELLO: 'bonjour', GOODBYE: 'au revoir', GOOD: 'bon', MORNING: 'matin', AFTERNOON: 'après-midi', NIGHT: 'nuit',
    'THANK-YOU': 'merci', PLEASE: "s'il vous plaît", SORRY: 'pardon', YES: 'oui', NO: 'non', WELCOME: 'bienvenue',
    ME: 'je', YOU: 'vous', MY: 'mon', YOUR: 'votre', NAME: 'nom', WHAT: 'quoi', WHO: 'qui', WORK: 'travail',
    FRIEND: 'ami', MEET: 'rencontrer', NICE: 'agréable', DEAF: 'sourd', HEARING: 'entendant', SIGN: 'signer',
    LEARN: 'apprendre', UNDERSTAND: 'comprendre', NOT: 'pas', WHERE: 'où', HELP: 'aider', NEED: 'besoin',
    WANT: 'vouloir', ROOM: 'salle', MEETING: 'réunion', BATHROOM: 'toilettes', OFFICE: 'bureau', HERE: 'ici',
    THERE: 'là-bas', LEFT: 'gauche', RIGHT: 'droite', GO: 'aller', COME: 'venir', WAIT: 'attendre',
    AGAIN: 'encore', SLOW: 'lentement', HOW: 'comment', WHEN: 'quand', TODAY: "aujourd'hui", TOMORROW: 'demain',
  },
};

/**
 * A sign further than this from every known one is not written down. It only stops
 * clear nonsense: "pnpm learn-signs <folder> --practice" shows that an unknown sign
 * is often as near to a known one as a real one is, hence the choices below.
 */
export const UNSURE_DISTANCE = 0.8;
const CHOICES = 2;

export interface WatchView {
  text: string;
  /** What the last sign may have been instead. */
  choices: { id: string; word: string }[];
  /** The last sign looked like none of the known ones. */
  unsure: boolean;
}

type Piece = { kind: 'sign'; id: string; options: string[] } | { kind: 'letters'; letters: string };

/** Turns recognised signs and letters into a sentence that can be corrected. */
export function createWatchController(onChange: (view: WatchView) => void) {
  let pieces: Piece[] = [];
  let lang: Lang = 'en';
  let unsure = false;

  const show = () => {
    const last = pieces.at(-1);
    onChange({
      text: pieces.map(p => (p.kind === 'sign' ? SIGN_WORDS[lang][p.id] : p.letters[0] + p.letters.slice(1).toLowerCase()))
        .join(' '),
      choices: last?.kind === 'sign'
        ? last.options.filter(id => id !== last.id).slice(0, CHOICES).map(id => ({ id, word: SIGN_WORDS[lang][id] })) : [],
      unsure,
    });
  };

  return {
    sign(matches: Match[]) {
      unsure = !matches.length || matches[0].distance > UNSURE_DISTANCE;
      if (!unsure) {
        pieces.push({ kind: 'sign', id: matches[0].id, options: matches.slice(0, CHOICES + 1).map(m => m.id) });
      }
      show();
    },
    letter(letter: string) {
      unsure = false;
      const last = pieces.at(-1);
      if (last?.kind === 'letters') last.letters += letter;
      else pieces.push({ kind: 'letters', letters: letter });
      show();
    },
    choose(id: string) {
      const last = pieces.at(-1);
      if (last?.kind === 'sign') last.id = id;
      show();
    },
    undo() {
      const last = pieces.at(-1);
      if (last?.kind === 'letters' && last.letters.length > 1) last.letters = last.letters.slice(0, -1);
      else pieces.pop();
      unsure = false;
      show();
    },
    clear() {
      pieces = [];
      unsure = false;
      show();
    },
    setLang(next: Lang) {
      lang = next;
      show();
    },
  };
}
