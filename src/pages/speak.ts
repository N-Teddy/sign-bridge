import { FIGURE_KIND } from '../config';
import { createStage } from '../figure/stage';
import { createStickFigure } from '../figure/stick';
import { createSwapFigure } from '../figure/swap';
import { loadVrmFigure } from '../figure/vrm';
import { loadLibrary, type SignLibrary } from '../signs/library';
import { ClipPlayer } from '../signs/player';
import { sentencesToSigns } from '../signs/face';
import type { Lang } from '../signs/text-to-signs';
import { mountWatch } from './watch-screen';
import { createSpeechSource, type SpeechError, type SpeechSource } from '../speech/recogniser';
import { languageOf } from '../speech/which-language';

export type StatusKey = SpeechError;

export interface SpeakView {
  tokens: string[];
  /** Places in `tokens` of words that have no sign and cannot be spelled. */
  unsigned: number[];
  active: number | null;
  heard: string;
  status: StatusKey | null;
  lang: Lang;
  listening: boolean;
  /** Which languages it is listening for. */
  hint: 'hint-both' | 'hint-one' | null;
}

export const STRINGS: Record<Lang, Record<string, string>> = {
  en: {
    'mic-on': 'Start listening',
    'mic-off': 'Stop listening',
    'sign-it': 'Sign it',
    'type-here': 'Or type here',
    clear: 'Clear',
    'hint-both': 'Listening. Speak English or French.',
    'hint-one': 'Listening. Speak English, or tap FR for French.',
    unsupported: 'This browser cannot listen. Type your words instead.',
    'permission-denied': 'The microphone is blocked. Allow it in the browser settings, or type your words.',
    network: 'Listening needs an internet connection. Type your words instead.',
    other: 'Listening stopped. Try again.',
    privacy: 'Your speech is sent to Google to be turned into text.',
    'mode-speak': 'Speak',
    'mode-sign': 'Sign',
    'camera-on': 'Start camera',
    'camera-off': 'Stop camera',
    letters: 'Spell letters',
    words: 'Sign words',
    undo: 'Undo',
    'say-it': 'Say it aloud',
    'or-maybe': 'Or was it:',
    'camera-wait': 'Getting ready. The first time takes about half a minute.',
    'camera-ready': 'Show your head, arms and hips. Put your hands down after each sign.',
    'camera-letters': 'Hold each letter still for a moment.',
    'camera-seeing': 'Watching…',
    'camera-nobody': 'Nobody is in the picture.',
    'camera-unsure': 'I did not recognise that sign. Try again.',
    'camera-blocked': 'The camera is blocked or missing. Allow it in the browser settings.',
    'camera-failed': 'The camera tracking did not load. Reload the page and try again.',
    'camera-privacy': 'The camera picture stays on this device. Reading signs is an experiment: it knows 50 signs and makes mistakes, so check the words before you rely on them.',
    notice: 'Demo. A computer traced the signs from videos of signers, and no deaf person has checked the result. This does not replace an interpreter.',
    sources: 'Where the signs come from',
  },
  fr: {
    'mic-on': 'Commencer à écouter',
    'mic-off': "Arrêter d'écouter",
    'sign-it': 'Signer',
    'type-here': 'Ou écrivez ici',
    clear: 'Effacer',
    'hint-both': "J'écoute. Parlez en français ou en anglais.",
    'hint-one': "J'écoute. Parlez en français, ou touchez EN pour l'anglais.",
    unsupported: 'Ce navigateur ne peut pas écouter. Écrivez vos mots.',
    'permission-denied': 'Le micro est bloqué. Autorisez-le dans les réglages du navigateur, ou écrivez vos mots.',
    network: "L'écoute a besoin d'une connexion internet. Écrivez vos mots.",
    other: "L'écoute s'est arrêtée. Réessayez.",
    privacy: 'Votre voix est envoyée à Google pour être transformée en texte.',
    'mode-speak': 'Parler',
    'mode-sign': 'Signer',
    'camera-on': 'Démarrer la caméra',
    'camera-off': 'Arrêter la caméra',
    letters: 'Épeler des lettres',
    words: 'Signer des mots',
    undo: 'Annuler',
    'say-it': 'Dire à voix haute',
    'or-maybe': 'Ou bien :',
    'camera-wait': 'Préparation. La première fois prend environ une demi-minute.',
    'camera-ready': 'Montrez la tête, les bras et les hanches. Baissez les mains après chaque signe.',
    'camera-letters': 'Tenez chaque lettre immobile un instant.',
    'camera-seeing': 'Je regarde…',
    'camera-nobody': "Il n'y a personne dans l'image.",
    'camera-unsure': "Je n'ai pas reconnu ce signe. Réessayez.",
    'camera-blocked': 'La caméra est bloquée ou absente. Autorisez-la dans les réglages du navigateur.',
    'camera-failed': "Le suivi de la caméra ne s'est pas chargé. Rechargez la page et réessayez.",
    'camera-privacy': "L'image de la caméra reste sur cet appareil. La lecture des signes est un essai : elle connaît 50 signes et fait des erreurs. Vérifiez les mots avant de vous y fier.",
    notice: "Démo. Un ordinateur a tracé les signes à partir de vidéos, et aucune personne sourde n'a vérifié le résultat. Ceci ne remplace pas un interprète.",
    sources: "D'où viennent les signes",
  },
};

export function createSpeakController(
  { library, player, speech }: { library: SignLibrary; player: ClipPlayer; speech: SpeechSource },
  onChange: (view: SpeakView) => void,
) {
  const view: SpeakView = { tokens: [], unsigned: [], active: null, heard: '', status: null, lang: 'en', listening: false, hint: null };
  const update = (change: Partial<SpeakView>) => {
    Object.assign(view, change);
    view.hint = !view.listening ? null : speech.bilingual ? 'hint-both' : 'hint-one';
    onChange({ ...view });
  };
  /** Sentences are queued one after another, however long each takes to load. */
  let loading: Promise<void> = Promise.resolve();
  let sentencesLoading = 0;
  let playing = false;
  /** Goes up on clear, so sentences still loading at that moment are dropped. */
  let round = 0;

  player.onStart = index => {
    while (index > 0 && !view.tokens[index]) index--;
    update({ active: index });
  };
  player.onIdle = () => {
    playing = false;
    update({ active: null });
  };

  /** People mix languages, so the words decide, and the EN/FR button only settles what could be either. */
  const submitText = (text: string, lang: Lang = languageOf(text, view.lang)): Promise<void> => {
    const sentences = sentencesToSigns(text, lang, library.lexicon, library.has);
    const signs = sentences.map(s => s.token);
    const startsCaption = !playing && sentencesLoading === 0;
    const base = startsCaption ? 0 : view.tokens.length;
    const words = signs.map(s => s.text);
    const unsigned = signs.flatMap((s, i) => (s.kind === 'unsigned' ? [base + i] : []));
    update({
      tokens: startsCaption ? words : [...view.tokens, ...words],
      unsigned: startsCaption ? unsigned : [...view.unsigned, ...unsigned],
    });

    const mine = round;
    const clips = signs.flatMap((s, i) =>
      (s.kind === 'sign' ? [s.id] : s.kind === 'spell' ? s.ids : []).map(id => ({ clip: library.getClip(id), tokenIndex: base + i, face: sentences[i].face })));
    sentencesLoading++;
    loading = loading.then(async () => {
      for (const { clip: coming, ...item } of clips) {
        const clip = await coming;
        if (!clip || mine !== round) continue;
        playing = true;
        player.enqueue({ clip, ...item });
      }
      sentencesLoading--;
    });
    return loading;
  };

  speech.onInterim = heard => update({ heard });
  speech.onFinal = (text, lang) => {
    update({ heard: '' });
    void submitText(text, lang);
  };
  speech.onError = status => update({ status, heard: '', listening: false });

  return {
    submitText,
    toggleMic() {
      if (view.listening) {
        speech.stop();
        update({ listening: false });
      } else {
        update({ status: null });
        speech.start(view.lang);
        update({ listening: speech.active });
      }
    },
    stopMic() {
      if (!view.listening) return;
      speech.stop();
      update({ listening: false, heard: '' });
    },
    setLang(lang: Lang) {
      update({ lang });
      speech.setLang(lang);
    },
    clear() {
      round++;
      playing = false;
      player.clear();
      update({ tokens: [], unsigned: [], active: null, heard: '', status: null });
    },
  };
}

export async function mountSpeak(): Promise<void> {
  const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const caption = el('caption');
  const text = el<HTMLInputElement>('text');
  const mic = el<HTMLButtonElement>('mic');

  // The avatar is a big download, so the drawn figure signs until it arrives.
  const figure = createSwapFigure(createStickFigure());
  if (FIGURE_KIND === 'vrm') {
    loadVrmFigure('/avatar/avatar.vrm').then(figure.use, (error: unknown) =>
      console.warn('The avatar did not load, so the drawn figure stays', error));
  }
  const library = await loadLibrary();
  const stage = createStage(el<HTMLCanvasElement>('stage'));
  stage.add(figure);
  const player = new ClipPlayer(figure);
  stage.onTick(dt => {
    player.update(dt);
    figure.update!(dt);
  });

  const render = (view: SpeakView) => {
    const s = STRINGS[view.lang];
    document.documentElement.lang = view.lang;
    for (const node of document.querySelectorAll<HTMLElement>('[data-text]')) node.textContent = s[node.dataset.text!];
    text.placeholder = s['type-here'];
    text.setAttribute('aria-label', s['type-here']);
    mic.textContent = s[view.listening ? 'mic-off' : 'mic-on'];
    mic.classList.toggle('on', view.listening);
    for (const lang of ['en', 'fr'] as const) el(lang).setAttribute('aria-pressed', String(view.lang === lang));
    el('heard').textContent = view.heard || (view.hint ? s[view.hint] : '');
    el('status').textContent = view.status ? s[view.status] : '';
    caption.replaceChildren(...view.tokens.flatMap((token, i) => {
      if (!token) return [];
      const word = document.createElement('span');
      word.textContent = token;
      word.classList.toggle('active', i === view.active);
      word.classList.toggle('unsigned', view.unsigned.includes(i));
      return [word, ' '];
    }));
    caption.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  };

  const controller = createSpeakController({ library, player, speech: createSpeechSource() }, render);
  const watch = mountWatch(library, () => lang);
  let lang: Lang = navigator.language.startsWith('fr') ? 'fr' : 'en';
  const setLang = (next: Lang) => {
    lang = next;
    controller.setLang(next);
    watch.setLang(next);
  };
  setLang(lang);
  // One direction at a time: the phone never listens, draws and watches all at once.
  const setMode = (mode: 'speak' | 'sign') => {
    document.body.dataset.mode = mode;
    for (const m of ['speak', 'sign'] as const) el(`mode-${m}`).setAttribute('aria-pressed', String(m === mode));
    if (mode === 'sign') controller.stopMic();
    else watch.stop();
    stage.setRunning(mode === 'speak');
  };
  el('mode-speak').onclick = () => setMode('speak');
  el('mode-sign').onclick = () => setMode('sign');
  setMode('speak');
  mic.onclick = () => controller.toggleMic();
  el('en').onclick = () => setLang('en');
  el('fr').onclick = () => setLang('fr');
  el('clear').onclick = () => controller.clear();
  el<HTMLFormElement>('form').onsubmit = event => {
    event.preventDefault();
    if (!text.value.trim()) return;
    void controller.submitText(text.value);
    text.value = '';
  };
  document.body.classList.add('ready');
}
