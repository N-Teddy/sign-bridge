import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { mkClip, mkFrame } from '../src/test-helpers';
import { listClips, readSign, saveClip } from './save-clip';

let tmp: string;
beforeEach(() => { tmp = mkdtempSync(path.join(tmpdir(), 'clips-')); });
afterEach(() => rmSync(tmp, { recursive: true }));

const frames = () => [mkFrame(0, 0), mkFrame(33, 1)];

test('saveClip writes the clip under its id', () => {
  const file = saveClip(tmp, mkClip(frames(), 'HELLO'));
  expect(path.basename(file)).toBe('HELLO.json');
  expect(JSON.parse(readFileSync(file, 'utf8')).id).toBe('HELLO');
});

test('saveClip refuses an id that is a path', () => {
  expect(() => saveClip(tmp, mkClip(frames(), '../../evil'))).toThrow(/id/);
  expect(readdirSync(tmp)).toEqual([]);
});

test('a clip can be used as soon as it is saved', () => {
  expect(listClips(tmp)).toEqual([]);
  expect(readSign(tmp, 'HELLO.json')).toBeNull();
  saveClip(tmp, mkClip(frames(), 'YES'));
  saveClip(tmp, mkClip(frames(), 'HELLO'));
  expect(listClips(tmp)).toEqual(['HELLO', 'YES']);
  expect(JSON.parse(readSign(tmp, 'index.json')!)).toEqual(['HELLO', 'YES']);
  expect(JSON.parse(readSign(tmp, 'HELLO.json')!).id).toBe('HELLO');
});

test('the word list is not listed as a clip, and files outside the folder are not served', () => {
  writeFileSync(path.join(tmp, 'lexicon.json'), '{}');
  expect(listClips(tmp)).toEqual([]);
  expect(readSign(tmp, 'lexicon.json')).toBe('{}');
  expect(readSign(path.join(tmp, 'x'), '../lexicon.json')).toBeNull();
});
