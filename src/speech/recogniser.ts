import type { Lang } from '../signs/text-to-signs';
import { createPicker } from './pick';
import { languageOf } from './which-language';

export const SPEECH_LOCALE: Record<Lang, string> = { en: 'en-GB', fr: 'fr-FR' };

export type SpeechError = 'unsupported' | 'permission-denied' | 'network' | 'other';

export interface SpeechSource {
  start(lang: Lang): void;
  stop(): void;
  setLang(lang: Lang): void;
  readonly active: boolean;
  /** True when English and French are both understood without choosing one first. */
  readonly bilingual: boolean;
  onInterim: ((text: string) => void) | null;
  /** `lang` is the language that was spoken. */
  onFinal: ((text: string, lang: Lang) => void) | null;
  onError: ((e: SpeechError) => void) | null;
}

const ERRORS: Record<string, SpeechError | null> = {
  'not-allowed': 'permission-denied',
  'service-not-allowed': 'permission-denied',
  network: 'network',
  'no-speech': null,
  aborted: null,
};

type Recogniser = new () => any;
type OpenMic = () => Promise<MediaStream>;

const browserRecogniser = () => {
  const g = globalThis as any;
  return (g.SpeechRecognition ?? g.webkitSpeechRecognition) as Recogniser | undefined;
};

/** Since this version Chrome on a computer can run two listeners on one microphone. Phones and other browsers cannot. */
const TWO_LISTENERS_SINCE = 135;
function browserMic(): OpenMic | undefined {
  const agent = (globalThis.navigator as any)?.userAgentData;
  const chrome = agent?.brands?.find((b: { brand: string }) => b.brand === 'Google Chrome');
  if (!chrome || agent.mobile || Number(chrome.version) < TWO_LISTENERS_SINCE || !navigator.mediaDevices) return undefined;
  return () => navigator.mediaDevices.getUserMedia({ audio: true });
}

interface Listener {
  lang: Lang;
  rec: any;
  /** The browser is still busy with the last start(); starting again before it ends would throw. */
  running: boolean;
  started: boolean;
}

/** With `openMic`, an English and a French listener share the microphone, so nobody has to choose a language. */
export function createSpeechSource(
  Ctor: Recogniser | undefined = browserRecogniser(), openMic: OpenMic | undefined = browserMic(),
): SpeechSource {
  let wanted = false;
  let lang: Lang = 'en';
  let both = !!Ctor && !!openMic;
  let mic: MediaStream | null = null;
  /** Goes up at every start and stop, so that a microphone that opens too late is let go. */
  let turn = 0;
  const listeners: Listener[] = Ctor
    ? (both ? ['en', 'fr'] as const : ['en'] as const)
      .map(l => ({ lang: l, rec: new Ctor(), running: false, started: false }))
    : [];

  const picker = createPicker({
    onText: (text, spoken) => source.onFinal?.(text, spoken),
    onInterim: text => source.onInterim?.(text),
  });

  const release = (stream: MediaStream | null) => { for (const t of stream?.getAudioTracks() ?? []) t.stop(); };
  const releaseWhenDone = () => {
    if (wanted || listeners.some(l => l.running)) return;
    release(mic);
    mic = null;
  };
  const halt = () => {
    turn++;
    wanted = false;
    for (const l of listeners) if (l.running) l.rec.stop();
    releaseWhenDone();
  };
  const fail = (error: SpeechError) => {
    halt();
    source.onError?.(error);
  };
  const begin = (l: Listener) => {
    if (!both) l.lang = lang;
    l.rec.lang = SPEECH_LOCALE[l.lang];
    l.started = false;
    try {
      if (both) l.rec.start(mic!.getAudioTracks()[0]);
      else l.rec.start();
      l.running = true;
    } catch {
      fail('other');
    }
  };
  const beginIdle = () => {
    // Without two listeners, the one of the button's language does the work.
    for (const l of both ? listeners : listeners.slice(0, 1)) if (wanted && !l.running) begin(l);
  };

  const source: SpeechSource = {
    start(next) {
      if (!listeners.length) return source.onError?.('unsupported');
      lang = next;
      picker.setLang(next);
      wanted = true;
      const mine = ++turn;
      if (!both || mic) return beginIdle();
      openMic!().then(stream => {
        if (mine !== turn) return release(stream);
        mic = stream;
        beginIdle();
      }, error => {
        if (mine === turn) fail(error?.name === 'NotAllowedError' ? 'permission-denied' : 'other');
      });
    },
    stop: halt,
    setLang(next) {
      lang = next;
      picker.setLang(next);
      if (!both && listeners[0]?.running) listeners[0].rec.stop();
    },
    get active() { return wanted; },
    get bilingual() { return both; },
    onInterim: null,
    onFinal: null,
    onError: null,
  };

  /** This browser ended one listener because the other one started. */
  const useOnlyOne = () => {
    both = false;
    picker.clear();
    release(mic);
    mic = null;
    for (const l of listeners) if (l.running) l.rec.stop();
    beginIdle();
  };

  for (const l of listeners) {
    l.rec.continuous = true;
    l.rec.interimResults = true;
    l.rec.onstart = () => { l.started = true; };
    l.rec.onresult = (event: any) => {
      const hear = (text: string, isFinal: boolean) => {
        if (both) picker.push(l.lang, text, isFinal);
        else if (isFinal) source.onFinal?.(text, languageOf(text, l.lang));
        else source.onInterim?.(text);
      };
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const text = event.results[i][0].transcript;
        if (event.results[i].isFinal) hear(text, true);
        else interim += text;
      }
      if (interim) hear(interim, false);
    };
    l.rec.onerror = (event: any) => {
      l.started = true;
      const error = event.error in ERRORS ? ERRORS[event.error] : 'other';
      if (error && wanted) fail(error);
    };
    // Chrome on Android stops after every sentence, and all browsers stop after a silence.
    l.rec.onend = () => {
      l.running = false;
      if (!wanted) return releaseWhenDone();
      if (both && !l.started && listeners.some(x => x.started)) return useOnlyOne();
      if (both || l === listeners[0]) begin(l);
    };
  }
  return source;
}
