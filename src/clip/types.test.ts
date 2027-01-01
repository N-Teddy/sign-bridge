import { mkClip, mkFrame } from '../test-helpers';
import { validateClip } from './types';

const ok = () => mkClip([mkFrame(0, 0), mkFrame(33, 1, { left: true })]);

test('accepts a valid clip', () => expect(validateClip(ok()).id).toBe('TEST'));

test.each([
  ['version', (c: any) => { c.version = 2; }],
  ['id', (c: any) => { c.id = '../x'; }],
  ['frames', (c: any) => { c.frames = []; }],
  ['pose', (c: any) => { c.frames[0].pose.pop(); }],
  ['left', (c: any) => { c.frames[1].left.pop(); }],
  ['finite', (c: any) => { c.frames[0].pose[0][1] = NaN; }],
  ['increasing', (c: any) => { c.frames[1].t = 0; }],
  ['consent', (c: any) => { c.source.consent = false; }],
  ['dataset', (c: any) => { c.source = { kind: 'dataset', signer: 'x', consent: true }; }],
  ['link', (c: any) => { c.source = { kind: 'built', signer: 'x', consent: false, dataset: 'D', licence: 'L' }; }],
  ['link', (c: any) => { c.source = { kind: 'dataset', signer: 'x', consent: false, dataset: 'D', licence: 'L' }; }],
  ['licence', (c: any) => { c.source = { kind: 'dataset', signer: 'x', consent: false, dataset: 'D', link: 'https://x.org/1' }; }],
])('rejects bad %s', (word, breakIt) => {
  const c = ok();
  breakIt(c);
  expect(() => validateClip(c)).toThrow(new RegExp(word));
});
