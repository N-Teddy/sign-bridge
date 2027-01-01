import { readFileSync } from 'node:fs';
import { resampleFrames } from '../clip/process';
import { mirrorFrames } from '../clip/span';
import { POSE, type Clip, type Frame, type Vec3 } from '../clip/types';
import { mkFrame } from '../test-helpers';
import { prepareSign, rankSigns, type Template } from './match';

const WORDS = ['HELLO', 'THANK-YOU', 'YES', 'NO', 'WHERE', 'DEAF', 'NAME', 'HELP', 'PLEASE', 'SORRY'];
const frames = (id: string): Frame[] => (JSON.parse(readFileSync(`public/signs/${id}.json`, 'utf8')) as Clip).frames;
const templates: Template[] = WORDS.map(id => ({ id, sign: prepareSign(frames(id))! }));
const best = (f: Frame[]) => rankSigns(prepareSign(f)!, templates)[0].id;

/** Another person: bigger, standing elsewhere, signing at another speed, seen by a shaky and slower camera. */
function someoneElse(f: Frame[]): Frame[] {
  const move = (p: Vec3, i: number): Vec3 => [p[0] * 1.2 + 0.05 + Math.sin(i * 7) * 0.004, p[1] * 1.2 - 0.03, p[2] * 1.1];
  const slow = f.map(x => ({ ...x, t: x.t * 1.4 }));
  return resampleFrames(slow, 9).map(x => ({
    t: x.t, pose: x.pose.map(move),
    left: x.left && x.left.map(p => p.map(v => v * 1.1) as Vec3),
    right: x.right && x.right.map(p => p.map(v => v * 1.1) as Vec3),
  }));
}

test('every sign is closest to itself when somebody else makes it', () =>
  expect(WORDS.map(w => best(someoneElse(frames(w))))).toEqual(WORDS));

/** Somebody close to the camera: the hand hangs low but stays in the picture before and after the sign. */
function handStaysInView(f: Frame[]): Frame[] {
  const open = frames('PLEASE')[0];
  const rest = (t: number, like: Frame): Frame => ({
    t, left: null, right: open.right,
    pose: like.pose.map((p, i) => (i === POSE.R_WRIST ? [-0.15, 0.08, 0.2] as Vec3 : p)),
  });
  const [first, last] = [f[0], f[f.length - 1]];
  const pause = Array.from({ length: 10 }, (_, i) => i * 100);
  return [
    ...pause.map(t => rest(t, first)), ...f.map(x => ({ ...x, t: x.t + 1000 })), ...pause.map(t => rest(last.t + 1100 + t, last)),
  ];
}

test('a resting hand in the picture is not part of the sign', () =>
  expect(WORDS.map(w => best(handStaysInView(frames(w))))).toEqual(WORDS));

test('a left-handed signer is understood', () => expect(best(mirrorFrames(frames('DEAF')))).toBe('DEAF'));

test('the best match comes first and each sign is listed once', () => {
  const ranked = rankSigns(prepareSign(frames('YES'))!, [...templates, templates[0]]);
  expect(ranked.map(r => r.id).sort()).toEqual([...WORDS].sort());
  expect(ranked[0]).toEqual({ id: 'YES', distance: 0 });
  expect(ranked[0].distance).toBeLessThan(ranked[1].distance);
});

test('nothing to match without a hand, or with a broken frame', () => {
  expect(prepareSign([mkFrame(0, 0), mkFrame(100, 0)])).toBeNull();
  expect(prepareSign([])).toBeNull();
});
