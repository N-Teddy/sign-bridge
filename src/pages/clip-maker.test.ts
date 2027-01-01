import { validateClip } from '../clip/types';
import { mkFrame } from '../test-helpers';
import { prepareClip } from './clip-maker';

const source = { kind: 'own-recording', signer: 'T', consent: true } as const;

test('prepareClip produces a valid 30 fps clip from ragged frames', () => {
  const raw = [mkFrame(12, 0, { left: true }), mkFrame(70, 1), mkFrame(133, 2, { left: true }), mkFrame(400, 6)];
  const clip = prepareClip(raw, { id: 'HELLO', source });
  expect(clip.fps).toBe(30);
  expect(clip.frames[0].t).toBe(0);
  expect(clip.frames[1].t).toBeCloseTo(33.3333, 3);
  expect(() => validateClip(clip)).not.toThrow();
});

test('prepareClip keeps only the trimmed part', () => {
  const raw = Array.from({ length: 31 }, (_, i) => mkFrame(i * 100 / 3, i));
  const clip = prepareClip(raw, { id: 'HELLO', source }, { startMs: 200, endMs: 500 });
  expect(clip.frames[0].t).toBe(0);
  expect(clip.frames[0].pose[0][0]).toBeCloseTo(6);
  expect(clip.frames.at(-1)!.t).toBeCloseTo(300, 0);
});

test('prepareClip refuses a recording without consent', () =>
  expect(() => prepareClip([mkFrame(0, 0), mkFrame(40, 1)],
    { id: 'X', source: { ...source, consent: false } })).toThrow(/consent/));

test('prepareClip explains a video with nobody in it', () =>
  expect(() => prepareClip([], { id: 'X', source })).toThrow(/Nobody/));
