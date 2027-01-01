import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { mkClip, mkFrame } from '../src/test-helpers';
import { ClipExistsError, listClips, readSign, saveClip } from './save-clip';

let tmp: string;
beforeEach(() => { tmp = mkdtempSync(path.join(tmpdir(), 'clips-')); });
afterEach(() => rmSync(tmp, { recursive: true }));

const frames = () => [mkFrame(0, 0), mkFrame(33, 1)];

test('saveClip writes the clip under its id', () => {
  const file = saveClip(tmp, mkClip(frames(), 'HELLO'));
  expect(path.basename(file)).toBe('HELLO.json');
  expect(JSON.parse(readFileSync(file, 'utf8')).id).toBe('HELLO');
});

test('saveClip keeps the clip it already has unless told to replace it', () => {
  const file = saveClip(tmp, mkClip(frames(), 'HELLO'));
  const before = readFileSync(file, 'utf8');
  const other = mkClip([mkFrame(0, 5), mkFrame(33, 6)], 'HELLO');
  expect(() => saveClip(tmp, other)).toThrow(ClipExistsError);
  expect(readFileSync(file, 'utf8')).toBe(before);
  saveClip(tmp, other, true);
  expect(JSON.parse(readFileSync(file, 'utf8')).frames[0].pose[0][0]).toBe(5);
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
