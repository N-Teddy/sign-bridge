import type { Lang } from '../signs/text-to-signs';

export const SPEECH_LOCALE: Record<Lang, string> = { en: 'en-GB', fr: 'fr-FR' };

export type SpeechError = 'unsupported' | 'permission-denied' | 'network' | 'other';

export interface SpeechSource {
  start(lang: Lang): void;
  stop(): void;
  setLang(lang: Lang): void;
  readonly active: boolean;
  onInterim: ((text: string) => void) | null;
  onFinal: ((text: string) => void) | null;
  onError: ((e: SpeechError) => void) | null;
}

const ERRORS: Record<string, SpeechError | null> = {
  'not-allowed': 'permission-denied',
  'service-not-allowed': 'permission-denied',
  network: 'network',
  'no-speech': null,
  aborted: null,
};

const browserRecogniser = () => {
  const g = globalThis as any;
  return (g.SpeechRecognition ?? g.webkitSpeechRecognition) as (new () => any) | undefined;
};

export function createSpeechSource(Ctor: (new () => any) | undefined = browserRecogniser()): SpeechSource {
  let wanted = false;
  /** The browser is still busy with the last start(); starting again before it ends would throw. */
  let running = false;
  let locale = SPEECH_LOCALE.en;
  const rec = Ctor && new Ctor();

  const source: SpeechSource = {
    start(lang) {
      if (!rec) return source.onError?.('unsupported');
      locale = SPEECH_LOCALE[lang];
      wanted = true;
      if (!running) begin();
    },
    stop() {
      wanted = false;
      if (running) rec.stop();
    },
    setLang(lang) {
      locale = SPEECH_LOCALE[lang];
      if (running) rec.stop();
    },
    get active() { return wanted; },
    onInterim: null,
    onFinal: null,
    onError: null,
  };

  const fail = (error: SpeechError) => {
    wanted = false;
    source.onError?.(error);
  };
  const begin = () => {
    rec.lang = locale;
    try {
      rec.start();
      running = true;
    } catch {
      fail('other');
    }
  };

  if (rec) {
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const text = event.results[i][0].transcript;
        if (event.results[i].isFinal) source.onFinal?.(text);
        else interim += text;
      }
      if (interim) source.onInterim?.(interim);
    };
    rec.onerror = (event: any) => {
      const error = event.error in ERRORS ? ERRORS[event.error] : 'other';
      if (error && wanted) fail(error);
    };
    // Chrome on Android stops after every sentence, and all browsers stop after a silence.
    rec.onend = () => {
      running = false;
      if (wanted) begin();
    };
  }
  return source;
}
