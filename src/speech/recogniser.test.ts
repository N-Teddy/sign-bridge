import { createSpeechSource } from './recogniser';

class Fake {
  static last: Fake;
  static all: Fake[] = [];
  tracks: unknown[] = [];
  onstart: (() => void) | null = null;
  lang = '';
  continuous = false;
  interimResults = false;
  starts = 0;
  stops = 0;
  onresult: ((e: any) => void) | null = null;
  onerror: ((e: any) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() { Fake.last = this; Fake.all.push(this); }
  start(track?: unknown) { this.starts++; this.tracks.push(track); }
  stop() { this.stops++; }
  emitResult(transcript: string, isFinal: boolean) {
    this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript }], { isFinal })] });
  }
  emitError(error: string) { this.onerror?.({ error }); }
  emitEnd() { this.onend?.(); }
}

test('reports unsupported', () => {
  const s = createSpeechSource(undefined), errs: string[] = [];
  s.onError = e => errs.push(e);
  s.start('en');
  expect(errs).toEqual(['unsupported']);
  expect(s.active).toBe(false);
});

test('starts in the right locale and passes results on', () => {
  const s = createSpeechSource(Fake), finals: string[] = [], interims: string[] = [];
  s.onFinal = t => finals.push(t);
  s.onInterim = t => interims.push(t);
  s.start('fr');
  expect(Fake.last.lang).toBe('fr-FR');
  expect(Fake.last.continuous).toBe(true);
  expect(Fake.last.interimResults).toBe(true);
  Fake.last.emitResult('bon', false);
  Fake.last.emitResult('bonjour', true);
  expect(interims).toEqual(['bon']);
  expect(finals).toEqual(['bonjour']);
});

test('restarts when the browser ends it', () => {
  const s = createSpeechSource(Fake);
  s.start('en');
  Fake.last.emitEnd();
  expect(Fake.last.starts).toBe(2);
  s.stop();
  Fake.last.emitEnd();
  expect(Fake.last.starts).toBe(2);
});

test('stops on a refused microphone or lost network', () => {
  for (const [code, want] of [['not-allowed', 'permission-denied'], ['network', 'network'], ['audio-capture', 'other']]) {
    const s = createSpeechSource(Fake), errs: string[] = [];
    s.onError = e => errs.push(e);
    s.start('en');
    Fake.last.emitError(code);
    Fake.last.emitEnd();
    expect(errs).toEqual([want]);
    expect(s.active).toBe(false);
    expect(Fake.last.starts).toBe(1);
  }
});

test('ignores silence', () => {
  const s = createSpeechSource(Fake), errs: string[] = [];
  s.onError = e => errs.push(e);
  s.start('en');
  Fake.last.emitError('no-speech');
  Fake.last.emitEnd();
  expect(errs).toEqual([]);
  expect(s.active).toBe(true);
});

test('setLang restarts in the new language', () => {
  const s = createSpeechSource(Fake);
  s.start('en');
  s.setLang('fr');
  Fake.last.emitEnd();
  expect(Fake.last.lang).toBe('fr-FR');
  expect(s.active).toBe(true);
});

test('can be switched off and on again before the browser has finished stopping', () => {
  const s = createSpeechSource(Fake);
  s.start('en');
  s.stop();
  s.start('en');
  expect(Fake.last.starts).toBe(1);
  Fake.last.emitEnd();
  expect(Fake.last.starts).toBe(2);
  expect(s.active).toBe(true);
});

test('the last words still arrive when the microphone is switched off mid-sentence', () => {
  const s = createSpeechSource(Fake), finals: string[] = [];
  s.onFinal = t => finals.push(t);
  s.start('en');
  s.stop();
  Fake.last.emitResult('thank you', true);
  expect(finals).toEqual(['thank you']);
});

describe('listening in both languages', () => {
  const flush = () => new Promise(resolve => setTimeout(resolve));
  let stopped: number;
  const track = () => ({ stop: () => { stopped++; }, clone: track });
  const openMic = async () => ({ getAudioTracks: () => [track()] }) as unknown as MediaStream;
  const setUp = async () => {
    const s = createSpeechSource(Fake, openMic), finals: string[][] = [], errs: string[] = [];
    s.onFinal = (text, lang) => finals.push([text, lang]);
    s.onError = e => errs.push(e);
    s.start('en');
    await flush();
    const [en, fr] = Fake.all;
    return { s, finals, errs, en, fr };
  };
  beforeEach(() => { Fake.all = []; stopped = 0; });

  test('one listener for each, both on the same microphone', async () => {
    const { s, finals, en, fr } = await setUp();
    expect(Fake.all.map(f => f.lang)).toEqual(['en-GB', 'fr-FR']);
    expect(Fake.all.every(f => f.starts === 1 && f.tracks[0])).toBe(true);
    expect(s.bilingual).toBe(true);
    fr.emitResult('bonjour où est la salle', true);
    expect(finals).toEqual([['bonjour où est la salle', 'fr']]);
    en.emitEnd();
    expect(en.starts).toBe(2);
    expect(en.tracks[1]).toBeTruthy();
  });

  test('switching off frees the microphone', async () => {
    const { s, en, fr } = await setUp();
    s.stop();
    expect([en.stops, fr.stops]).toEqual([1, 1]);
    en.emitEnd();
    fr.emitEnd();
    expect(stopped).toBeGreaterThan(0);
    expect([en.starts, fr.starts]).toEqual([1, 1]);
  });

  test('switched off before the microphone opened: nothing starts', async () => {
    const s = createSpeechSource(Fake, openMic);
    s.start('en');
    s.stop();
    await flush();
    expect(Fake.all.map(f => f.starts)).toEqual([0, 0]);
    expect(stopped).toBeGreaterThan(0);
  });

  test('a browser that allows only one listener keeps the one of the button', async () => {
    const { s, en, fr } = await setUp();
    fr.onstart?.();
    en.emitEnd(); // it ended without ever starting
    fr.emitEnd();
    expect(s.bilingual).toBe(false);
    expect(s.active).toBe(true);
    expect([en.starts, fr.starts]).toEqual([2, 1]);
    expect(en.tracks[1]).toBeUndefined();
  });

  test('one refusal is reported once', async () => {
    const { s, errs, en, fr } = await setUp();
    en.emitError('network');
    fr.emitError('network');
    expect(errs).toEqual(['network']);
    expect(s.active).toBe(false);
  });

  test('a blocked microphone is reported', async () => {
    const s = createSpeechSource(Fake, async () => { throw new DOMException('no', 'NotAllowedError'); }), errs: string[] = [];
    s.onError = e => errs.push(e);
    s.start('en');
    await flush();
    expect(errs).toEqual(['permission-denied']);
    expect(s.active).toBe(false);
  });
});
