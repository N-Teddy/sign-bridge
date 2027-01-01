import { readFileSync } from 'node:fs';
import { resampleFrames } from '../clip/process';
import { mirrorFrames } from '../clip/span';
import { POSE, type Clip, type Frame, type Vec3 } from '../clip/types';
import { mkFrame } from '../test-helpers';
import { createMatcher, learnScale, packSign, prepareSign, unpackSign, type Template } from './match';

const WORDS = ['HELLO', 'THANK-YOU', 'YES', 'NO', 'WHERE', 'DEAF', 'NAME', 'HELP', 'PLEASE', 'SORRY'];
const frames = (id: string): Frame[] => (JSON.parse(readFileSync(`public/signs/${id}.json`, 'utf8')) as Clip).frames;
const templates: Template[] = WORDS.map(id => ({ id, sign: prepareSign(frames(id))! }));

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

/** Small differences between people in everything: the scale to compare by when nothing better is known. */
const anybody = templates.flatMap((t, k) => [-1, 0, 1].map(by => ({
  id: t.id, sign: t.sign.map(m => m.map(h => h && h.map((v, i) => v + by * Math.sin(k * 31 + i * 17) * 0.1))) as Template['sign'],
})));
const rank = createMatcher(templates, learnScale(anybody));
const best = (f: Frame[]) => rank(prepareSign(f)!)[0].id;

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
  const ranked = createMatcher([...templates, templates[0]], learnScale(anybody))(prepareSign(frames('YES'))!);
  expect(ranked.map(r => r.id).sort()).toEqual([...WORDS].sort());
  expect(ranked[0]).toEqual({ id: 'YES', distance: 0 });
  expect(ranked[0].distance).toBeLessThan(ranked[1].distance);
});

test('nothing to match without a hand, or with a broken frame', () => {
  expect(prepareSign([mkFrame(0, 0), mkFrame(100, 0)])).toBeNull();
  expect(prepareSign([])).toBeNull();
});

/** A hand held still at some height, with the fingers stretched or bent. */
const held = (height: number, bend: number): Template['sign'] => {
  const f = frames('THANK-YOU')[0];
  const still = [0, 100, 200, 300].map(t => ({
    ...f, t, left: null,
    pose: f.pose.map((p, i) => (i === POSE.R_WRIST ? [p[0], height, p[2]] as Vec3 : p)),
    right: f.right!.map(([x, y, z], i) => (i % 4 === 0 && i > 4 ? [x, y * (1 - bend), z] as Vec3 : [x, y, z] as Vec3)),
  }));
  return prepareSign(still)!;
};

test('a sign so quick that the camera saw its top only once is still looked at', () => {
  const f = frames('THANK-YOU')[0];
  const at = (t: number, height: number): Frame =>
    ({ ...f, t, left: null, pose: f.pose.map((p, i) => (i === POSE.R_WRIST ? [p[0], height, p[2]] as Vec3 : p)) });
  expect(prepareSign([at(0, 0.12), at(110, 0.2), at(220, 0.45), at(330, 0.2), at(440, 0.12)])).not.toBeNull();
});

test('it learns from people which differences matter', () => {
  // People hold both signs at any height; only the fingers tell them apart.
  const people = [0.15, 0.25, 0.35, 0.45].flatMap(h => [
    { id: 'STRETCHED', sign: held(h, 0) }, { id: 'STRETCHED', sign: held(h, 0.05) },
    { id: 'BENT', sign: held(h, 0.4) }, { id: 'BENT', sign: held(h, 0.45) },
  ]);
  const matcher = createMatcher([{ id: 'STRETCHED', sign: held(0.15, 0) }, { id: 'BENT', sign: held(0.45, 0.4) }], learnScale(people));
  expect(matcher(held(0.45, 0.03))[0].id).toBe('STRETCHED');
  expect(matcher(held(0.15, 0.42))[0].id).toBe('BENT');
});

test('a sign with one example is not beaten by one that merely has more examples', () => {
  const scale = learnScale(anybody);
  // Both are equally far from what was signed, but MANY had three chances.
  const matcher = createMatcher([
    { id: 'MANY', sign: held(0.3, 0) }, { id: 'MANY', sign: held(0.3, 0) }, { id: 'MANY', sign: held(0.3, 0) },
    { id: 'ONE', sign: held(0.3, 0) },
  ], scale);
  expect(matcher(held(0.35, 0.1))[0].id).toBe('ONE');
});

test('a sign survives being saved and read back', () => {
  const sign = prepareSign(frames('HELP'))!;
  const back = unpackSign(JSON.parse(JSON.stringify(packSign(sign))));
  expect(back.map(m => m.map(h => h?.length))).toEqual(sign.map(m => m.map(h => h?.length)));
  const [first, second] = rank(back);
  expect(first.id).toBe('HELP');
  expect(first.distance).toBeLessThan(second.distance / 5);
});
