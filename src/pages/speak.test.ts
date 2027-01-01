import lexicon from '../../public/signs/lexicon.json';
import type { SignLibrary } from '../signs/library';
import type { ClipPlayer, PlayItem } from '../signs/player';
import type { Lang, Lexicon } from '../signs/text-to-signs';
import type { SpeechError, SpeechSource } from '../speech/recogniser';
import { mkClip, mkFrame } from '../test-helpers';
import { createSpeakController, STRINGS, type SpeakView } from './speak';

class FakePlayer {
  items: PlayItem[] = [];
  cleared = 0;
  onStart: ((i: number) => void) | null = null;
  onIdle: (() => void) | null = null;
  enqueue(item: PlayItem) { this.items.push(item); }
  clear() { this.cleared++; this.items = []; }
}
class FakeSpeech implements SpeechSource {
  active = false;
  lang = '';
  onInterim: ((t: string) => void) | null = null;
  onFinal: ((t: string, lang: Lang) => void) | null = null;
  bilingual = true;
  onError: ((e: SpeechError) => void) | null = null;
  start(lang: string) { this.active = true; this.lang = lang; }
  stop() { this.active = false; }
  setLang(lang: string) { this.lang = lang; }
  emitError(e: SpeechError) { this.active = false; this.onError?.(e); }
}

let player: FakePlayer, speech: FakeSpeech, view: SpeakView, broken: Set<string>;
let missing: Set<string>;
let delays: Record<string, Promise<void>>;
let ctl: ReturnType<typeof createSpeakController>;
const flush = () => new Promise(resolve => setTimeout(resolve));
const played = () => player.items.map(i => i.clip.id);

beforeEach(() => {
  player = new FakePlayer();
  speech = new FakeSpeech();
  broken = new Set();
  delays = {};
  missing = new Set();
  const library: SignLibrary = {
    lexicon: lexicon as Lexicon,
    has: id => !missing.has(id),
    getClip: async id => {
      await delays[id];
      return broken.has(id) ? null : mkClip([mkFrame(0, 0), mkFrame(33, 1)], id);
    },
  };
  ctl = createSpeakController({ library, player: player as unknown as ClipPlayer, speech }, v => { view = v; });
});

test('typed text queues signs and fills the caption', async () => {
  await ctl.submitText('hello Teddy');
  expect(view.tokens).toEqual(['hello', 'teddy']);
  expect(player.items.map(i => [i.clip.id, i.tokenIndex])).toEqual(
    [['HELLO', 0], ['LETTER-T', 1], ['LETTER-E', 1], ['LETTER-D', 1], ['LETTER-D', 1], ['LETTER-Y', 1]]);
});

test('a word with no sign stays in the caption, marked as unsigned', async () => {
  missing.add('LETTER-Z');
  await ctl.submitText('hello Zed friend');
  expect(view.tokens).toEqual(['hello', 'zed', 'friend']);
  expect(view.unsigned).toEqual([1]);
  expect(player.items.map(i => [i.clip.id, i.tokenIndex])).toEqual([['HELLO', 0], ['FRIEND', 2]]);
  await ctl.submitText('Zed');
  expect(view.unsigned).toEqual([1, 3]);
  ctl.clear();
  expect(view.unsigned).toEqual([]);
});

test('each sign brings its face', async () => {
  await ctl.submitText('Hello. Where is the room?');
  expect(player.items.map(i => [i.clip.id, i.face!.browsDown > 0.5])).toEqual([['HELLO', false], ['WHERE', true], ['ROOM', true]]);
});

test('a broken clip is skipped and the rest still play', async () => {
  broken.add('HELLO');
  await ctl.submitText('hello friend');
  expect(played()).toEqual(['FRIEND']);
});

test('final speech is signed in the chosen language', async () => {
  ctl.setLang('fr');
  ctl.toggleMic();
  expect(speech.lang).toBe('fr');
  speech.onInterim!('mer');
  expect(view.heard).toBe('mer');
  speech.onFinal!('merci', 'fr');
  await flush();
  expect(view.heard).toBe('');
  expect(played()).toEqual(['THANK-YOU']);
  expect(view.listening).toBe(true);
});

test('a second sentence joins the caption while the first is still playing', async () => {
  await ctl.submitText('yes');
  await ctl.submitText('no');
  expect(view.tokens).toEqual(['yes', 'no']);
  expect(player.items.map(i => i.tokenIndex)).toEqual([0, 1]);
  player.onIdle!();
  await ctl.submitText('hello');
  expect(view.tokens).toEqual(['hello']);
});

test('sentences keep their order when the first one loads slowly', async () => {
  let arrive = () => {};
  delays.YES = new Promise(resolve => { arrive = resolve; });
  const first = ctl.submitText('yes');
  const second = ctl.submitText('no');
  await flush();
  arrive();
  await Promise.all([first, second]);
  expect(played()).toEqual(['YES', 'NO']);
});

test('a sentence still loading when cleared is not signed', async () => {
  let arrive = () => {};
  delays.YES = new Promise(resolve => { arrive = resolve; });
  const first = ctl.submitText('yes');
  ctl.clear();
  arrive();
  await first;
  expect(played()).toEqual([]);
});

test('a two-sign phrase highlights its one caption entry', async () => {
  await ctl.submitText('my name is Teddy');
  expect(view.tokens).toEqual(['my name is', '', 'teddy']);
  player.onStart!(1);
  expect(view.active).toBe(0);
});

test('a speech error shows a message and typing still works', async () => {
  ctl.toggleMic();
  speech.emitError('unsupported');
  expect(view.status).toBe('unsupported');
  expect(view.listening).toBe(false);
  await ctl.submitText('yes');
  expect(played()).toEqual(['YES']);
});

test('switching the microphone on again clears the old message', () => {
  ctl.toggleMic();
  speech.emitError('network');
  ctl.toggleMic();
  expect(view.status).toBeNull();
  expect(view.listening).toBe(true);
  ctl.toggleMic();
  expect(view.listening).toBe(false);
});

test('the caption follows the player', async () => {
  await ctl.submitText('yes no');
  player.onStart!(1);
  expect(view.active).toBe(1);
  player.onIdle!();
  expect(view.active).toBeNull();
});

test('clear empties the player and the caption', async () => {
  await ctl.submitText('yes');
  ctl.clear();
  expect(player.cleared).toBe(1);
  expect(view.tokens).toEqual([]);
});

test('every string exists in both languages', () =>
  expect(Object.keys(STRINGS.fr).sort()).toEqual(Object.keys(STRINGS.en).sort()));

test('the microphone stops when the camera takes its turn', () => {
  ctl.stopMic();
  expect(view?.listening ?? false).toBe(false);
  ctl.toggleMic();
  speech.onInterim!('hel');
  ctl.stopMic();
  expect(speech.active).toBe(false);
  expect(view.listening).toBe(false);
  expect(view.heard).toBe('');
});

test('French is signed while the page is in English, spoken or typed', async () => {
  speech.onFinal!('merci', 'fr');
  await flush();
  await ctl.submitText('Bonjour');
  expect(played()).toEqual(['THANK-YOU', 'HELLO']);
  expect(view.lang).toBe('en');
});

test('while listening, the page says which languages it understands', () => {
  ctl.toggleMic();
  expect(view.hint).toBe('hint-both');
  speech.bilingual = false;
  ctl.setLang('fr');
  expect(view.hint).toBe('hint-one');
  ctl.toggleMic();
  expect(view.hint).toBeNull();
});
