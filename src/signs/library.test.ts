import lexicon from '../../public/signs/lexicon.json';
import { mkClip, mkFrame } from '../test-helpers';
import { loadLibrary } from './library';

const hello = mkClip([mkFrame(0, 0), mkFrame(33, 1)], 'HELLO');
const calls: string[] = [];
const fakeFetch = (files: Record<string, unknown>) => (async (url: string) => {
  calls.push(url);
  const name = url.replace('/signs/', '');
  return name in files ? new Response(JSON.stringify(files[name])) : new Response('not here', { status: 404 });
}) as unknown as typeof fetch;

beforeEach(() => { calls.length = 0; });
afterEach(() => { vi.restoreAllMocks(); });

test('getClip returns null for a missing or broken clip and keeps working', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const lib = await loadLibrary('/signs', fakeFetch({
    'lexicon.json': lexicon, 'index.json': ['HELLO', 'BAD', 'GONE'], 'HELLO.json': hello, 'BAD.json': { nonsense: true },
  }));
  expect(lib.has('HELLO')).toBe(true);
  expect(lib.has('NOPE')).toBe(false);
  expect(await lib.getClip('BAD')).toBeNull();
  expect(await lib.getClip('GONE')).toBeNull();
  expect((await lib.getClip('HELLO'))!.id).toBe('HELLO');
  expect(warn).toHaveBeenCalledTimes(2);
});

test('a clip is fetched once, and a failed one is tried again', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const files: Record<string, unknown> = { 'lexicon.json': lexicon, 'index.json': ['HELLO', 'LATE'], 'HELLO.json': hello };
  const lib = await loadLibrary('/signs', fakeFetch(files));
  await lib.getClip('HELLO');
  await lib.getClip('HELLO');
  expect(calls.filter(u => u.endsWith('HELLO.json'))).toHaveLength(1);
  expect(await lib.getClip('LATE')).toBeNull();
  files['LATE.json'] = { ...hello, id: 'LATE' };
  expect((await lib.getClip('LATE'))?.id).toBe('LATE');
});

test('loading fails clearly when the word list is missing', async () =>
  expect(loadLibrary('/signs', fakeFetch({}))).rejects.toThrow(/lexicon/));
