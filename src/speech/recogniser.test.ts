import { createSpeechSource } from './recogniser';

class Fake {
  static last: Fake;
  lang = '';
  continuous = false;
  interimResults = false;
  starts = 0;
  stops = 0;
  onresult: ((e: any) => void) | null = null;
  onerror: ((e: any) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() { Fake.last = this; }
  start() { this.starts++; }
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
