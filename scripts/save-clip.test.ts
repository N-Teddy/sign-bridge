import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { mkClip, mkFrame } from '../src/test-helpers';
import { saveClip } from './save-clip';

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
