import type { Clip } from '../clip/types';
import { createMatcher, prepareSign, unpackSign, type Match, type PackedSign, type PreparedSign, type Scale } from '../recognise/match';
import { createSegmenter } from '../recognise/segment';
import { createSpeller, letterExamples } from '../recognise/spell';
import type { SignLibrary } from '../signs/library';
import type { Lang } from '../signs/text-to-signs';
import type { Tracker } from '../track/tracker';
import { STRINGS } from './speak';
import { createWatchController } from './watch';

const SPOKEN: Record<Lang, string> = { en: 'en-GB', fr: 'fr-FR' };
const LETTERS = [...'ABCDEFGHIKLMNOPQRSTUVWXY'];

/** Written by scripts/learn-signs.ts. */
interface People { scale: Scale; signs: { id: string; sign: PackedSign }[] }
interface Ready { tracker: Tracker; rank: (sign: PreparedSign) => Match[]; speller: ReturnType<typeof createSpeller> }

/** The camera half of the page: watches somebody sign and writes down what it recognises. */
export function mountWatch(library: SignLibrary, language: () => Lang) {
  const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const camera = el<HTMLVideoElement>('camera');
  const button = el<HTMLButtonElement>('camera-button');
  const lettersButton = el<HTMLButtonElement>('letters');
  const status = el('camera-status');

  let spelling = false;
  let message = '';
  let bad = false;
  let text = '';
  let on = false;
  /** Goes up at every start and stop, so that work from before it is dropped. */
  let turn = 0;
  let loading: Promise<Ready> | null = null;

  const paint = () => {
    const s = STRINGS[language()];
    button.textContent = s[on ? 'camera-off' : 'camera-on'];
    button.classList.toggle('on', on);
    lettersButton.textContent = s[spelling ? 'words' : 'letters'];
    status.textContent = message ? s[message] : '';
    status.classList.toggle('bad', bad);
  };
  const say = (key: string, problem = false) => {
    if (key === message && problem === bad) return;
    message = key;
    bad = problem;
    paint();
  };

  const controller = createWatchController(view => {
    text = view.text;
    el('seen').textContent = view.text;
    const row = el('choices');
    row.replaceChildren(...(view.choices.length ? [STRINGS[language()]['or-maybe']] : []), ...view.choices.map(c => {
      const choice = document.createElement('button');
      choice.type = 'button';
      choice.textContent = c.word;
      choice.onclick = () => controller.choose(c.id);
      return choice;
    }));
    if (view.unsure) say('camera-unsure', true);
  });

  const prepare = async (): Promise<Ready> => {
    const clips = async (ids: string[]) =>
      (await Promise.all(ids.filter(library.has).map(library.getClip))).filter((c): c is Clip => c !== null);
    const getPeople = async (): Promise<People> => {
      const response = await fetch('/recognise/people.json');
      if (!response.ok) throw new Error(`people.json: HTTP ${response.status}`);
      return response.json();
    };
    const [{ createTracker }, words, letters, people] = await Promise.all([
      import('../track/tracker'), clips(library.lexicon.signs), clips(LETTERS.map(l => `LETTER-${l}`)), getPeople(),
    ]);
    const dictionary = words.flatMap(c => {
      const sign = prepareSign(c.frames);
      return sign ? [{ id: c.id, sign }] : [];
    });
    return {
      tracker: await createTracker(),
      rank: createMatcher([...dictionary, ...people.signs.map(s => ({ id: s.id, sign: unpackSign(s.sign) }))], people.scale),
      speller: createSpeller(letterExamples(letters)),
    };
  };

  const stop = () => {
    turn++;
    on = false;
    for (const track of (camera.srcObject as MediaStream | null)?.getTracks() ?? []) track.stop();
    camera.srcObject = null;
    say('');
    paint();
  };

  const start = async () => {
    const mine = ++turn;
    on = true;
    say('camera-wait');
    paint();
    const stream = await navigator.mediaDevices
      ?.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false }).catch(() => null);
    if (!stream || mine !== turn) {
      for (const track of stream?.getTracks() ?? []) track.stop();
      if (mine === turn) {
        stop();
        say('camera-blocked', true);
      }
      return;
    }
    camera.srcObject = stream;
    // Stopping while the picture is still opening makes play() fail; the turn check below handles that.
    await camera.play().catch(() => {});
    loading ??= prepare();
    const ready = await loading.catch(error => {
      console.error(error);
      loading = null;
      return null;
    });
    if (mine !== turn) return;
    if (!ready) {
      stop();
      say('camera-failed', true);
      return;
    }
    const segmenter = createSegmenter();
    const look = () => {
      if (mine !== turn) return;
      const frame = ready.tracker.look(camera);
      if (!frame) say('camera-nobody');
      else if (spelling) {
        segmenter.reset();
        const letter = ready.speller.push(frame);
        if (letter) controller.letter(letter);
        say('camera-letters');
      } else {
        const frames = segmenter.push(frame);
        const sign = frames && prepareSign(frames);
        if (sign) controller.sign(ready.rank(sign));
        else if (segmenter.signing) say('camera-seeing');
        else if (!bad) say('camera-ready');
      }
      // Between two looks the page gets time to draw and to react to taps.
      setTimeout(look, 0);
    };
    look();
  };

  button.onclick = () => { if (on) stop(); else void start(); };
  lettersButton.onclick = () => {
    spelling = !spelling;
    paint();
  };
  el('undo').onclick = () => controller.undo();
  el('clear-seen').onclick = () => controller.clear();
  el('say').onclick = () => {
    if (!text) return;
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = SPOKEN[language()];
    speechSynthesis.cancel();
    speechSynthesis.speak(speech);
  };

  return {
    stop,
    setLang(lang: Lang) {
      controller.setLang(lang);
      paint();
    },
  };
}
