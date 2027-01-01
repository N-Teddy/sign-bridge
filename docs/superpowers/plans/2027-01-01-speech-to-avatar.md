# Speech to Avatar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A web page where a hearing person speaks or types English or French and an avatar signs the words from a library of recorded sign clips.

**Architecture:** A sign clip is a JSON file of tracked body and hand points over time, made from a video by a clip maker page that runs MediaPipe in the browser. A figure (rigged VRM avatar or drawn stick figure) plays clips; a ten-sign trial decides which figure the demo uses. Text is turned into a queue of sign clips by a word table per language, and the browser's speech recognition feeds that text.

**Tech Stack:** Node 24, Vite 8, TypeScript 7, Vitest 5, three 0.188, @pixiv/three-vrm 3.7, @mediapipe/tasks-vision 1.5. No UI framework. No Python in this plan.

**Spec:** `docs/superpowers/specs/2027-01-01-sign-language-demo-design.md`

**Scope:** This plan covers steps 0 and 1 of the spec's order of work. Signs to text (step 2) and the two-way conversation screen with turn-taking and the keyboard for the deaf person (step 3) each get their own plan afterwards.

## Global Constraints

- Target browser: Chrome on Android, mid-range phone, live connection. Develop and test first in Chrome on the laptop.
- Camera video is processed in the browser and never uploaded or stored. Only tracked points are saved.
- The app states on screen that speech audio goes to an outside service (see Task 12 copy).
- No paid services.
- All caches and data go on D:. The C: drive has 10 GB free.
- A clip of kind `own-recording` is only saved when the signer's consent is recorded. A clip of kind `dataset` must come from a source whose licence allows sharing changed versions (ASL Signbank, PopSign; not ASL Citizen or WLASL) and carries the dataset's name, licence and a link to the video. (Changed 2027-01-01, see the spec.)
- The app is never described as understandable to deaf people or as a replacement for interpreters (see Task 12 copy).
- Sign language: American Sign Language. Spoken languages: English and French.
- Coordinates everywhere ("avatar space"): metres, origin midway between the hips, +X toward the signer's left, +Y up, +Z toward the camera.
- Where this plan names a MediaPipe or three-vrm call, confirm it against the installed package's type definitions before use; the names are from earlier versions.
- Tasks marked **OWNER STEP** need the project owner at the camera. Stop and ask; do not fake the result.

## Review Focus

1. **No speech recognition, or microphone refused.** The page says so in plain words and the typed text box still makes the avatar sign. (Tasks 11, 12)
2. **Words the library does not have:** names, numbers, accented letters, emoji. They are fingerspelled or dropped, and the signs after them still play. (Task 9)
3. **The recogniser stops by itself** (Chrome on Android ends after each utterance; connection drops). It restarts while the microphone is on; on a network error it stops and says so. (Task 11)
4. **Speech faster than signing.** The queue keeps its order, plays faster when long, and can be cleared. (Task 10)
5. **A clip file is missing or broken.** That sign is skipped with a console warning and the rest play. (Tasks 10, 12)

---

## File Structure

```
index.html                    speak screen
clip-maker.html               clip maker
vite.config.ts                two pages + save-clip plugin
scripts/fetch-models.mjs      downloads MediaPipe models, copies wasm
scripts/build-sign-index.mjs  writes public/signs/index.json
scripts/save-clip.ts          writes a posted clip into public/signs
src/config.ts                 FIGURE_KIND and timing constants
src/test-helpers.ts           frame and clip builders for tests
src/clip/types.ts             Vec3, Frame, Clip, validateClip
src/clip/rest.ts              REST_FRAME
src/clip/process.ts           interpolate, resample, fill gaps, smooth, trim
src/track/convert.ts          MediaPipe results to Frame
src/track/tracker.ts          runs MediaPipe over a video
src/figure/types.ts           Figure
src/figure/stage.ts           three.js scene, camera, render loop
src/figure/stick.ts           drawn figure
src/figure/retarget.ts        points to bone rotations (pure maths)
src/figure/vrm.ts             rigged avatar
src/signs/text-to-signs.ts    text to sign tokens
src/signs/library.ts          loads lexicon and clips
src/signs/player.ts           plays a queue of clips on a figure
src/speech/recogniser.ts      wraps browser speech recognition
src/pages/clip-maker.ts       clip maker page logic
src/pages/speak.ts            speak screen logic
public/signs/lexicon.json     word tables, English and French
public/signs/<ID>.json        one clip per sign
public/avatar/avatar.vrm      avatar model
```

Tests sit beside the code as `*.test.ts`.

---

### Task 1: Project skeleton and clip format

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`, `index.html`, `clip-maker.html`, `src/test-helpers.ts`, `src/clip/types.ts`
- Test: `src/clip/types.test.ts`

**Interfaces:**
- Produces:

```ts
export type Vec3 = [number, number, number];
export const POSE = { NOSE: 0, L_SHOULDER: 1, R_SHOULDER: 2, L_ELBOW: 3, R_ELBOW: 4,
                      L_WRIST: 5, R_WRIST: 6, L_HIP: 7, R_HIP: 8 } as const;
export interface Frame {
  t: number;              // ms from clip start
  pose: Vec3[];           // 9 points in POSE order, avatar space
  left: Vec3[] | null;    // 21 points, MediaPipe hand order, avatar-space axes,
  right: Vec3[] | null;   //   relative to that hand's wrist (point 0 is [0,0,0])
}
export interface ClipSource { kind: 'own-recording' | 'dataset'; signer: string; consent: boolean; dataset?: string }
export interface Clip { version: 1; id: string; fps: number; frames: Frame[]; source: ClipSource }
export function validateClip(value: unknown): Clip;   // throws Error naming the first problem
// src/test-helpers.ts
export function mkFrame(t: number, x: number, hands?: { left?: boolean; right?: boolean }): Frame; // every pose point [x,0,0]; a present hand has every point [x,0,0] except point 0
export function mkClip(frames: Frame[], id?: string): Clip;  // fps 30, own-recording, consent true
```

- [ ] **Step 1: Set up the project.** `git init`. The owner asked for pnpm, not npm; its store is already on D:. Create `package.json` with scripts `dev` (`vite`), `build` (`vite build`), `test` (`vitest run`), `fetch-models`, `build-sign-index`; dev dependencies `vite@^8`, `vitest@^5`, `typescript@^7`, `@types/three`; dependencies `three@^0.188.0`, `@pixiv/three-vrm@^3.7.0`, `@mediapipe/tasks-vision@^1.5.0`. `vite.config.ts` builds both HTML pages. `.gitignore`: `node_modules`, `dist`, `public/models`, `public/wasm`, `public/signs/index.json`.

- [ ] **Step 2: Write the failing tests**

```ts
const ok = () => mkClip([mkFrame(0, 0), mkFrame(33, 1, { left: true })]);
test('accepts a valid clip', () => expect(validateClip(ok()).id).toBe('TEST'));
test.each([
  ['version', (c: any) => { c.version = 2; }],
  ['id', (c: any) => { c.id = '../x'; }],               // id must match /^[A-Z0-9-]+$/
  ['frames', (c: any) => { c.frames = []; }],
  ['pose', (c: any) => { c.frames[0].pose.pop(); }],    // must be 9 points
  ['left', (c: any) => { c.frames[1].left.pop(); }],    // must be 21 points or null
  ['finite', (c: any) => { c.frames[0].pose[0][1] = NaN; }],
  ['increasing', (c: any) => { c.frames[1].t = 0; }],   // t strictly increasing from 0
  ['consent', (c: any) => { c.source.consent = false; }],
  ['dataset', (c: any) => { c.source = { kind: 'dataset', signer: 'x', consent: true }; }],
])('rejects bad %s', (word, breakIt) => {
  const c = ok(); breakIt(c);
  expect(() => validateClip(c)).toThrow(new RegExp(word));
});
```

- [ ] **Step 3: Run `pnpm test`.** Expected: FAIL, `validateClip` not defined.
- [ ] **Step 4: Implement `src/clip/types.ts` and `src/test-helpers.ts`.**
- [ ] **Step 5: Run `pnpm test`.** Expected: PASS, 10 tests.
- [ ] **Step 6: Commit** `project skeleton and clip format`.
- [ ] **Step 7: OWNER STEP.** Ask the owner to create a private online repository and add it as `origin`; push. The project lives on a removable drive and needs an off-machine copy.

---

### Task 2: Clip processing

**Files:**
- Create: `src/clip/rest.ts`, `src/clip/process.ts`
- Test: `src/clip/process.test.ts`

**Interfaces:**
- Consumes: `Frame`, `Clip`, `mkFrame`, `mkClip`.
- Produces:

```ts
export const REST_FRAME: Frame;  // t 0, arms at sides, both hands null. Pose in POSE order:
// [0,0.65,0.05] [0.18,0.45,0] [-0.18,0.45,0] [0.20,0.18,0] [-0.20,0.18,0]
// [0.20,-0.07,0.03] [-0.20,-0.07,0.03] [0.10,0,0] [-0.10,0,0]
export function lerpFrame(a: Frame, b: Frame, k: number): Frame;  // a hand null on one side: copy the other; null on both: null
export function clipDuration(clip: Clip): number;                 // t of the last frame
export function sampleClip(clip: Clip, tMs: number): Frame;       // clamps outside the clip
export function resampleFrames(frames: Frame[], fps: number): Frame[];   // t = i*1000/fps, starting at 0
export function fillHandGaps(frames: Frame[], maxGap?: number): Frame[]; // default 5: interpolates a null run of up to maxGap frames that has the hand on both sides
export function smoothFrames(frames: Frame[], window?: number): Frame[]; // default 3: centred mean per coordinate; a null hand stays null and is left out of neighbours' means
export function trimClip(clip: Clip, startMs: number, endMs: number): Clip; // t rebased to 0; throws if fewer than 2 frames remain
export function roundClip(clip: Clip, decimals?: number): Clip;   // default 4
```

- [ ] **Step 1: Write the failing tests**

```ts
test('lerpFrame is halfway at 0.5', () =>
  expect(lerpFrame(mkFrame(0, 0), mkFrame(100, 2), 0.5).pose[0][0]).toBeCloseTo(1));
test('lerpFrame copies the only hand present', () =>
  expect(lerpFrame(mkFrame(0, 0), mkFrame(100, 2, { left: true }), 0.5).left![1][0]).toBe(2));
test('sampleClip interpolates and clamps', () => {
  const c = mkClip([mkFrame(0, 0), mkFrame(100, 10)]);
  expect(sampleClip(c, 25).pose[0][0]).toBeCloseTo(2.5);
  expect(sampleClip(c, -5).pose[0][0]).toBe(0);
  expect(sampleClip(c, 999).pose[0][0]).toBe(10);
});
test('resampleFrames gives uniform times from zero', () => {
  const out = resampleFrames([mkFrame(40, 0), mkFrame(90, 5), mkFrame(240, 20)], 10);
  expect(out.map(f => f.t)).toEqual([0, 100, 200]);
  expect(out[1].pose[0][0]).toBeCloseTo(10);
});
test('fillHandGaps fills short gaps only', () => {
  const H = { left: true };
  const short = [mkFrame(0, 0, H), mkFrame(1, 0), mkFrame(2, 4, H)];
  expect(fillHandGaps(short)[1].left![1][0]).toBeCloseTo(2);
  const long = [mkFrame(0, 0, H), ...[1, 2, 3, 4, 5, 6].map(t => mkFrame(t, 0)), mkFrame(7, 4, H)];
  expect(fillHandGaps(long)[3].left).toBeNull();
  expect(fillHandGaps([mkFrame(0, 0), mkFrame(1, 1, H)])[0].left).toBeNull(); // open-ended gap
});
test('smoothFrames averages neighbours and keeps null hands', () => {
  const out = smoothFrames([mkFrame(0, 0), mkFrame(1, 3), mkFrame(2, 0)]);
  expect(out[1].pose[0][0]).toBeCloseTo(1);
  expect(out[1].left).toBeNull();
});
test('trimClip rebases time and refuses an empty result', () => {
  const c = mkClip([0, 100, 200, 300].map(t => mkFrame(t, t)));
  expect(trimClip(c, 100, 200).frames.map(f => f.t)).toEqual([0, 100]);
  expect(() => trimClip(c, 250, 260)).toThrow();
});
test('every function returns finite numbers for REST_FRAME', () =>
  expect(lerpFrame(REST_FRAME, REST_FRAME, 0.3).pose.flat().every(Number.isFinite)).toBe(true));
```

- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL, functions not defined.
- [ ] **Step 3: Implement `src/clip/rest.ts` and `src/clip/process.ts`.** None of the functions change their input.
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `clip processing`.

---

### Task 3: Tracking

**Files:**
- Create: `src/track/convert.ts`, `src/track/tracker.ts`, `scripts/fetch-models.mjs`
- Test: `src/track/convert.test.ts`

**Interfaces:**
- Consumes: `Frame`, `Vec3`, `POSE`.
- Produces:

```ts
export interface Lm { x: number; y: number; z: number }
export function toAvatarSpace(p: Lm): Vec3;   // [x, -y, -z]
export function assignHands(handWrists: { x: number; y: number }[],
  poseWrists: { left: { x: number; y: number }; right: { x: number; y: number } }
): { left: number | null; right: number | null };   // indexes into handWrists
export function buildFrame(t: number, poseWorld: Lm[] | undefined, poseImage: Lm[] | undefined,
  hands: { world: Lm[]; image: Lm[] }[]): Frame | null;   // null when there is no pose
export interface Tracker { track(video: HTMLVideoElement, onProgress?: (fraction: number) => void): Promise<Frame[]>; close(): void }
export function createTracker(): Promise<Tracker>;
```

`assignHands` rule: each hand goes to the nearer pose wrist in image coordinates. If two hands want the same side, the nearer keeps it and the other takes the free side. A hand more than 0.25 image units from both wrists is dropped. MediaPipe's own left/right label is ignored, because it assumes a mirrored image.

`buildFrame` takes MediaPipe pose indexes 0, 11, 12, 13, 14, 15, 16, 23, 24 into POSE order, moves the origin to the midpoint of the hips, and stores each hand relative to its own wrist.

- [ ] **Step 1: Write the failing tests**

```ts
test('toAvatarSpace flips y and z', () => expect(toAvatarSpace({ x: 1, y: 2, z: 3 })).toEqual([1, -2, -3]));
// compare with toBeCloseTo wherever a flipped zero could appear: toEqual treats -0 and 0 as different
const wrists = { left: { x: 0.7, y: 0.5 }, right: { x: 0.3, y: 0.5 } };
test('assignHands matches by distance', () =>
  expect(assignHands([{ x: 0.31, y: 0.5 }, { x: 0.69, y: 0.5 }], wrists)).toEqual({ left: 1, right: 0 }));
test('assignHands resolves two hands near one wrist', () =>
  expect(assignHands([{ x: 0.68, y: 0.5 }, { x: 0.6, y: 0.5 }], wrists)).toEqual({ left: 0, right: 1 }));
test('assignHands drops a far hand and handles none', () => {
  expect(assignHands([{ x: 0.5, y: 0.05 }], wrists)).toEqual({ left: null, right: null });
  expect(assignHands([], wrists)).toEqual({ left: null, right: null });
});
test('buildFrame centres on the hips and makes hands wrist-relative', () => {
  const world = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
  world[23] = { x: 0.2, y: 0.1, z: 0 }; world[24] = { x: 0, y: 0.1, z: 0 };
  const image = world.map(() => ({ x: 0.5, y: 0.5, z: 0 }));
  image[15] = { x: 0.7, y: 0.5, z: 0 }; image[16] = { x: 0.3, y: 0.5, z: 0 };
  const hand = { world: Array.from({ length: 21 }, (_, i) => ({ x: 1 + i, y: 0, z: 0 })),
                 image: Array.from({ length: 21 }, () => ({ x: 0.7, y: 0.5, z: 0 })) };
  const f = buildFrame(5, world, image, [hand])!;
  expect(f.pose[POSE.L_HIP][0]).toBeCloseTo(0.1);
  expect(f.pose[POSE.L_HIP][1]).toBeCloseTo(0);
  expect(f.left![0].every(v => Math.abs(v) < 1e-9)).toBe(true);
  expect(f.left![2][0]).toBeCloseTo(2);
  expect(f.right).toBeNull();
});
test('buildFrame returns null without a pose', () => expect(buildFrame(0, undefined, undefined, [])).toBeNull());
```

- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `src/track/convert.ts`.**
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: Write `scripts/fetch-models.mjs`.** It downloads `pose_landmarker_full.task` and `hand_landmarker.task` from `https://storage.googleapis.com/mediapipe-models/` (paths `pose_landmarker/pose_landmarker_full/float16/latest/` and `hand_landmarker/hand_landmarker/float16/latest/`) into `public/models/`, and copies `node_modules/@mediapipe/tasks-vision/wasm` to `public/wasm`. Run `pnpm run fetch-models`. Expected: both `.task` files exist and are larger than 1 MB.
- [ ] **Step 6: Implement `src/track/tracker.ts`.** `createTracker` makes a `PoseLandmarker` (1 pose) and a `HandLandmarker` (2 hands), running mode `VIDEO`, GPU delegate, retrying with CPU if creation throws. `track` mutes the video, sets `playbackRate = 0.25`, plays it, and on every `requestVideoFrameCallback` runs both landmarkers with timestamp `metadata.mediaTime * 1000`, calls `buildFrame`, and keeps non-null frames. It resolves on `ended`. Slow playback lets tracking keep up on this laptop; skipped frames are repaired later by `resampleFrames`. Checked by hand in Task 7.
- [ ] **Step 7: Commit** `tracking`.

---

### Task 4: Stage and stick figure

**Files:**
- Create: `src/figure/types.ts`, `src/figure/stage.ts`, `src/figure/stick.ts`
- Test: `src/figure/stick.test.ts`

**Interfaces:**
- Consumes: `Frame`, `POSE`, `REST_FRAME`.
- Produces:

```ts
export interface Figure { readonly object: THREE.Object3D; applyFrame(frame: Frame): void; dispose(): void }
export interface Stage { add(f: Figure): void; remove(f: Figure): void; onTick(cb: (dtMs: number) => void): void; dispose(): void }
export function createStage(canvas: HTMLCanvasElement): Stage;
export const HAND_SEGMENTS: [number, number][];   // the 21 MediaPipe hand connections
export function stickGeometry(frame: Frame): { points: Vec3[]; segments: [number, number][] };
export function createStickFigure(): Figure;
```

`stickGeometry` points: the 9 pose points, then the midpoint of the shoulders (index 9), then 21 points per present hand placed at that side's pose wrist (left hand first). Body segments, 9 of them: shoulder to shoulder, each shoulder to elbow, each elbow to wrist, each shoulder to its hip, hip to hip, shoulder midpoint to nose. Every figure keeps its hips at the world origin. Stage camera: field of view 40, at `(0, 0.3, 1.5)` looking at `(0, 0.3, 0)`; the canvas follows its element's size.

- [ ] **Step 1: Write the failing tests**

```ts
test('body only', () => {
  const g = stickGeometry(REST_FRAME);
  expect(g.points).toHaveLength(10);
  expect(g.segments).toHaveLength(9);
});
test('a hand sits on its wrist', () => {
  const f = { ...REST_FRAME, left: Array.from({ length: 21 }, (_, i) => [i * 0.01, 0, 0] as Vec3) };
  const g = stickGeometry(f);
  expect(g.points).toHaveLength(31);
  expect(g.segments).toHaveLength(30);
  expect(g.points[10]).toEqual(REST_FRAME.pose[POSE.L_WRIST]);
  expect(g.points[12][0]).toBeCloseTo(REST_FRAME.pose[POSE.L_WRIST][0] + 0.02);
  expect(Math.max(...g.segments.flat())).toBeLessThan(31);
});
test('HAND_SEGMENTS has 21 links over 21 points', () => {
  expect(HAND_SEGMENTS).toHaveLength(21);
  expect(new Set(HAND_SEGMENTS.flat()).size).toBe(21);
});
```

- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 3: Implement the three files.** The stick figure draws `stickGeometry` as line segments plus a sphere for the head and small spheres at fingertips.
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: See it.** Temporarily mount a stick figure with `REST_FRAME` in `index.html`; `pnpm run dev`; a figure with arms at its sides is visible and centred.
- [ ] **Step 6: Commit** `stage and stick figure`.

---

### Task 5: Points to bone rotations

**Files:**
- Create: `src/figure/retarget.ts`
- Test: `src/figure/retarget.test.ts`

**Interfaces:**
- Consumes: `Frame`, `Vec3`, `POSE`, `REST_FRAME`, `mkFrame`.
- Produces:

```ts
export type Quat = [number, number, number, number];   // x, y, z, w
export type HandBasis = { forward: Vec3; across: Vec3 };
export interface RestSkeleton { dir: Record<string, Vec3>; handBasis: { left: HandBasis; right: HandBasis } }
export const ARM_BONES: string[];     // 4 names
export const FINGER_BONES: string[];  // 30 names
export const REQUIRED_BONES: string[]; // the 4 + leftHand, rightHand + the 30 = 36
export function aimRotation(restDir: Vec3, targetDir: Vec3, parentWorld: Quat): Quat;  // local rotation; identity if targetDir has no length
export function basisRotation(rest: HandBasis, target: HandBasis): Quat;               // world rotation; identity if either basis is degenerate
export function solvePose(frame: Frame, rest: RestSkeleton): Record<string, Quat>;     // local rotation for each REQUIRED_BONES name
```

Bone names are three-vrm humanoid names. Each aim bone points from one tracked point to the next:

| Bone | From → to |
|---|---|
| `leftUpperArm`, `rightUpperArm` | shoulder → elbow (pose) |
| `leftLowerArm`, `rightLowerArm` | elbow → wrist (pose) |
| `…ThumbMetacarpal`, `…ThumbProximal`, `…ThumbDistal` | hand points 1→2, 2→3, 3→4 |
| `…IndexProximal`, `…IndexIntermediate`, `…IndexDistal` | 5→6, 6→7, 7→8 |
| `…Middle…` | 9→10, 10→11, 11→12 |
| `…Ring…` | 13→14, 14→15, 15→16 |
| `…Little…` | 17→18, 18→19, 19→20 |

The hand bone gets a full rotation from a basis: `forward` = hand point 0 → 9, `across` = point 17 → 5. Each rotation is solved in its parent's frame, walking upper arm → lower arm → hand → each finger from its base. A null hand gives identity for that hand bone and its 15 finger bones.

- [ ] **Step 1: Write the failing tests.** Test helpers in this file: `rot(q, v)` applies a quaternion to a vector; `mul(a, b)`; `expectVec` and `expectQuat` compare to 5 decimal places (`expectQuat` accepts `q` or `-q`); `tPose` is a `RestSkeleton` with `leftUpperArm` and `leftLowerArm` `[1,0,0]`, the right arm `[-1,0,0]`, left finger bones `[1,0,0]`, right `[-1,0,0]`, left thumb bones `[0.7,0,0.7]`, right `[-0.7,0,0.7]`, left basis `{forward:[1,0,0], across:[0,0,1]}`, right `{forward:[-1,0,0], across:[0,0,1]}`.

```ts
const I: Quat = [0, 0, 0, 1];
const Z90: Quat = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
test('aimRotation turns rest onto target', () =>
  expectVec(rot(aimRotation([1, 0, 0], [0, 1, 0], I), [1, 0, 0]), [0, 1, 0]));
test('aimRotation works under a rotated parent', () =>
  expectVec(rot(mul(Z90, aimRotation([1, 0, 0], [0, 0, 1], Z90)), [1, 0, 0]), [0, 0, 1]));
test('aimRotation survives opposite and empty targets', () => {
  expectVec(rot(aimRotation([1, 0, 0], [-1, 0, 0], I), [1, 0, 0]), [-1, 0, 0]);
  expect(aimRotation([1, 0, 0], [0, 0, 0], I)).toEqual(I);
});
test('basisRotation recovers a known rotation', () => {
  const rest = { forward: [1, 0, 0] as Vec3, across: [0, 0, 1] as Vec3 };
  const q = basisRotation(rest, { forward: rot(Z90, rest.forward), across: rot(Z90, rest.across) });
  expectVec(rot(q, [1, 0, 0]), [0, 1, 0]);
  expect(basisRotation(rest, { forward: [0, 0, 0], across: [0, 0, 0] })).toEqual(I);
});
test('solvePose raises the left arm straight up', () => {
  const f = structuredClone(REST_FRAME);
  f.pose[POSE.L_ELBOW] = [0.18, 0.75, 0]; f.pose[POSE.L_WRIST] = [0.18, 1.0, 0];
  const out = solvePose(f, tPose);
  expectVec(rot(out.leftUpperArm, [1, 0, 0]), [0, 1, 0]);
  expectQuat(out.leftLowerArm, I);
});
test('solvePose returns identity and no NaN for missing hands', () => {
  const out = solvePose(REST_FRAME, tPose);
  expect(Object.keys(out).sort()).toEqual([...REQUIRED_BONES].sort());
  expectQuat(out.leftHand, I); expectQuat(out.rightIndexDistal, I);
  expect(Object.values(out).flat().every(Number.isFinite)).toBe(true);
});
test('solvePose survives a frame with every point in one place', () => {
  const f = mkFrame(0, 0, { left: true, right: true });
  expect(Object.values(solvePose(f, tPose)).flat().every(Number.isFinite)).toBe(true);
});
```

- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `src/figure/retarget.ts`** using three's `Vector3`, `Quaternion` and `Matrix4`. `basisRotation` makes each basis orthonormal (keep `forward`, remove its part from `across`, cross them for the third axis) and returns target-basis times the inverse of rest-basis.
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `points to bone rotations`.

---

### Task 6: Rigged avatar

**Files:**
- Create: `src/figure/vrm.ts`, `public/avatar/avatar.vrm`, `public/avatar/LICENCE.txt`
- Test: `src/figure/vrm.test.ts`

**Interfaces:**
- Consumes: `Figure`, `solvePose`, `RestSkeleton`, `REQUIRED_BONES`.
- Produces:

```ts
export function missingBones(has: (name: string) => boolean): string[];
export function loadVrmFigure(url: string): Promise<Figure>;   // rejects with Error('Avatar is missing bones: a, b') if any are absent
```

- [ ] **Step 1: Get an avatar.** It must be a VRM file with all 30 finger bones and a licence that allows use and modification. First choice: one of pixiv's `AvatarSample` models from VRoid Hub. Second choice: a model from the `samples` folder of the `vrm-c/vrm-specification` repository. Read the licence fields in the file's VRM metadata and copy them, with the download address, into `public/avatar/LICENCE.txt`. If the licence forbids redistribution, add the file to `.gitignore`. Its appearance is a placeholder.
- [ ] **Step 2: Write the failing test**

```ts
test('missingBones lists what the avatar lacks', () => {
  expect(missingBones(() => true)).toEqual([]);
  expect(missingBones(n => n !== 'leftRingDistal')).toEqual(['leftRingDistal']);
});
```

- [ ] **Step 3: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 4: Implement `src/figure/vrm.ts`.** Load with `GLTFLoader` and `VRMLoaderPlugin`; call `VRMUtils.rotateVRM0` so every model faces +Z. Measure the `RestSkeleton` from the normalized bones in their rest pose: a bone's direction is its child's position minus its own (a distal finger bone reuses its parent's direction); the hand basis uses `hand → middleProximal` and `littleProximal → indexProximal`. `applyFrame` sets each normalized bone's quaternion from `solvePose` and calls `vrm.update(0)`. Shift the model so its hips sit at the origin.
- [ ] **Step 5: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 6: See it.** Temporarily mount the avatar with `REST_FRAME`; it stands facing the camera with arms at its sides, no twisted limbs.
- [ ] **Step 7: Commit** `rigged avatar`.

---

### Task 7: Clip maker

**Files:**
- Create: `src/pages/clip-maker.ts`, `scripts/save-clip.ts`
- Modify: `clip-maker.html`, `vite.config.ts`
- Test: `src/pages/clip-maker.test.ts`, `scripts/save-clip.test.ts`

**Interfaces:**
- Consumes: `createTracker`, everything in `clip/process.ts`, `validateClip`, `createStage`, `createStickFigure`, `loadVrmFigure`.
- Produces:

```ts
// src/pages/clip-maker.ts
export function prepareClip(raw: Frame[], meta: { id: string; source: ClipSource },
  trim?: { startMs: number; endMs: number }): Clip;
// order: fillHandGaps → resampleFrames(30) → smoothFrames → trimClip (if given) → roundClip → validateClip
// scripts/save-clip.ts
export function saveClip(dir: string, body: unknown): string;   // validates, writes <dir>/<id>.json, returns the path
```

The page, top to bottom: sign ID box (upper-cased as typed); signer name box; a tick box labelled "The person in this video agreed to their signing being used in this app"; two buttons, "Record with camera" and "Choose video file"; a progress bar while tracking; then three panes side by side, the source video, the stick figure and the avatar, looping in step, with a scrub slider and start and end trim sliders; a "Save clip" button. Recording shows a 3-2-1 countdown, then records up to 6 seconds with `MediaRecorder`, with a stop button. Save is disabled until the ID, the name and the tick are all present. Save posts the clip to `/__save-clip`, a dev-server-only route added in `vite.config.ts` that calls `saveClip('public/signs', body)`. The video stays in memory and is never sent. In this plan the clip maker only makes `own-recording` clips.

- [ ] **Step 1: Write the failing tests**

```ts
// clip-maker.test.ts
test('prepareClip produces a valid 30 fps clip from ragged frames', () => {
  const raw = [mkFrame(12, 0, { left: true }), mkFrame(70, 1), mkFrame(133, 2, { left: true }), mkFrame(400, 6)];
  const clip = prepareClip(raw, { id: 'HELLO', source: { kind: 'own-recording', signer: 'T', consent: true } });
  expect(clip.fps).toBe(30);
  expect(clip.frames[0].t).toBe(0);
  expect(clip.frames[1].t).toBeCloseTo(33.3333, 3);
  expect(() => validateClip(clip)).not.toThrow();
});
test('prepareClip refuses a recording without consent', () =>
  expect(() => prepareClip([mkFrame(0, 0), mkFrame(40, 1)],
    { id: 'X', source: { kind: 'own-recording', signer: 'T', consent: false } })).toThrow(/consent/));
// save-clip.test.ts (uses a temporary directory)
test('saveClip writes the clip under its id', () =>
  expect(readFileSync(saveClip(tmp, mkClip([mkFrame(0, 0), mkFrame(33, 1)], 'HELLO')), 'utf8')).toContain('"HELLO"'));
test('saveClip refuses an id that is a path', () =>
  expect(() => saveClip(tmp, { ...mkClip([mkFrame(0, 0), mkFrame(33, 1)]), id: '../../evil' })).toThrow(/id/));
```

- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `prepareClip`, `saveClip`, the dev route and the page.**
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: See it.** `pnpm run dev`, open `/clip-maker.html`, record a wave at the laptop camera. Expected: tracking finishes, both figures copy the wave beside the video, and Save creates `public/signs/TEST-WAVE.json`. Delete that file afterwards.
- [ ] **Step 6: Commit** `clip maker`.

---

### Task 8: Ten-sign trial (OWNER STEP)

**Files:**
- Create: `src/config.ts`, ten clips in `public/signs/`

**Interfaces:**
- Produces: `export const FIGURE_KIND: 'vrm' | 'stick';`

- [ ] **Step 1:** The owner records these ten signs in the clip maker, copying an online ASL dictionary: `HELLO`, `THANK-YOU`, `YES`, `NO`, `NAME`, `HELP`, `WHERE`, `WORK`, `LETTER-R`, `LETTER-Y`.
- [ ] **Step 2:** For each sign, compare the avatar with the source video on four points: hand shape, palm direction, place on the body, movement. A sign passes when all four match. Do the same for the stick figure. Record both scores here: avatar ___/10, stick figure ___/10.
- [ ] **Step 3:** Decide. Avatar 8 or more: `FIGURE_KIND = 'vrm'`. Otherwise stick figure 8 or more: `FIGURE_KIND = 'stick'`. Otherwise stop: tracking itself is not good enough, and the design needs revisiting with the owner before any later task.
- [ ] **Step 4: Commit** `ten-sign trial result` with the scores in the message.

---

### Task 9: Text to signs

**Files:**
- Create: `src/signs/text-to-signs.ts`, `public/signs/lexicon.json`
- Test: `src/signs/text-to-signs.test.ts`, `src/signs/lexicon.test.ts`

**Interfaces:**
- Produces:

```ts
export type Lang = 'en' | 'fr';
export interface LangTable { drop: string[]; phrases: Record<string, string[]>; words: Record<string, string> }
export interface Lexicon { signs: string[]; en: LangTable; fr: LangTable }
export type SignToken = { kind: 'sign'; id: string; text: string } | { kind: 'spell'; ids: string[]; text: string };
export function normalise(text: string, lang: Lang): string[];
export function textToSigns(text: string, lang: Lang, lexicon: Lexicon, available: (id: string) => boolean): SignToken[];
```

`normalise`: lower-case; curly apostrophes become straight; accents removed; everything except letters, digits, apostrophes and hyphens becomes a space; in French the elided forms `j' l' d' m' t' s' n' c' qu'` are split off as their own words; in English a trailing `'s` is removed. Table keys are compared after the same treatment.

`textToSigns`, per position: the longest matching phrase wins and yields one `sign` token per id, the first carrying the phrase as its `text` and the others an empty `text`; else a dropped word yields nothing; else a word in `words` yields a `sign` token; else the word is spelled, letter `a` → `LETTER-A`, digit `3` → `NUM-3`, other characters ignored. A sign whose clip is not `available` is spelled from its source word instead. A spell token lists only available ids and is left out if none remain.

The 50 signs: `HELLO GOODBYE GOOD MORNING AFTERNOON NIGHT THANK-YOU PLEASE SORRY YES NO WELCOME ME YOU MY YOUR NAME WHAT WHO WORK FRIEND MEET NICE DEAF HEARING SIGN LEARN UNDERSTAND NOT WHERE HELP NEED WANT ROOM MEETING BATHROOM OFFICE HERE THERE LEFT RIGHT GO COME WAIT AGAIN SLOW HOW WHEN TODAY TOMORROW`.

`lexicon.json` lists those ids and, for each language, the everyday words and inflected forms for every sign. Mappings that must be present: `i me je moi` → `ME`; `my mon ma mes` → `MY`; `thanks merci` and phrase `thank you` → `THANK-YOU`; phrases `s'il vous plait`, `s'il te plait` → `PLEASE`; `bonjour salut` → `HELLO`; phrase `au revoir` → `GOODBYE`; phrases `bonne nuit`, `bonsoir` → `GOOD NIGHT`; phrases `my name is`, `je m'appelle` → `MY NAME`; phrase `salle de reunion` → `MEETING ROOM`; `toilet toilets restroom toilettes` → `BATHROOM`; `don't not pas` → `NOT`; `where ou` → `WHERE` (`où` loses its accent in `normalise`). Drop lists: English `a an the is am are to of`; French `le la les l' un une est suis es sont de du des d' a ne n'`. A token's `text` is the normalised word.

- [ ] **Step 1: Write the failing tests** against `public/signs/lexicon.json`, with `all = () => true`, `ids = (t) => t.flatMap(x => x.kind === 'sign' ? [x.id] : [x.ids.map(i => i.replace(/^(LETTER|NUM)-/, '')).join('')])`.

```ts
test('English sentence', () =>
  expect(ids(textToSigns('Hello, my name is Teddy', 'en', lex, all))).toEqual(['HELLO', 'MY', 'NAME', 'TEDDY']));
test('French sentence', () =>
  expect(ids(textToSigns('Bonjour, je m’appelle Teddy', 'fr', lex, all))).toEqual(['HELLO', 'MY', 'NAME', 'TEDDY']));
test('drops small words', () => {
  expect(ids(textToSigns('Where is the meeting room?', 'en', lex, all))).toEqual(['WHERE', 'MEETING', 'ROOM']);
  expect(ids(textToSigns('Où est la salle de réunion ?', 'fr', lex, all))).toEqual(['WHERE', 'MEETING', 'ROOM']);
});
test('word forms and accents', () => {
  expect(ids(textToSigns('I am learning to sign', 'en', lex, all))).toEqual(['ME', 'LEARN', 'SIGN']);
  expect(ids(textToSigns('S’il vous plaît', 'fr', lex, all))).toEqual(['PLEASE']);
  expect(ids(textToSigns("s'il vous plait", 'fr', lex, all))).toEqual(['PLEASE']);
});
test('numbers are spelled digit by digit', () =>
  expect(textToSigns('Room 15', 'en', lex, all)[1]).toEqual({ kind: 'spell', ids: ['NUM-1', 'NUM-5'], text: '15' }));
test('nothing to sign', () => {
  expect(textToSigns('', 'en', lex, all)).toEqual([]);
  expect(textToSigns(' ?! 🙂 ', 'en', lex, all)).toEqual([]);
});
test('accented and unknown words are spelled with plain letters', () =>
  expect(ids(textToSigns('Noël', 'fr', lex, all))).toEqual(['NOEL']));
test('a sign with no clip is spelled instead', () => {
  const t = textToSigns('hello', 'en', lex, id => id !== 'HELLO');
  expect(t).toHaveLength(1);
  expect(t[0].kind).toBe('spell');
  expect(t[0].text).toBe('hello');
});
test('a phrase of two signs carries its text on the first token only', () =>
  expect(textToSigns('my name is', 'en', lex, all).map(t => t.text)).toEqual(['my name is', '']));
test('letters with no clip are left out, and the rest still come', () => {
  const t = textToSigns('hello zed', 'en', lex, id => id !== 'LETTER-Z');
  expect(t[1]).toEqual({ kind: 'spell', ids: ['LETTER-E', 'LETTER-D'], text: 'zed' });
});
// lexicon.test.ts
test('the lexicon is complete and consistent', () => {
  expect(lex.signs).toHaveLength(50);
  for (const lang of ['en', 'fr'] as const) {
    const used = [...Object.values(lex[lang].words), ...Object.values(lex[lang].phrases).flat()];
    expect(used.filter(id => !lex.signs.includes(id))).toEqual([]);
    expect(lex.signs.filter(id => !used.includes(id))).toEqual([]);
  }
});
```

- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `text-to-signs.ts` and write `lexicon.json`.**
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `text to signs`.

---

### Task 10: Sign library and player

**Files:**
- Create: `src/signs/library.ts`, `src/signs/player.ts`, `scripts/build-sign-index.mjs`
- Modify: `package.json` (`predev` and `prebuild` run `build-sign-index`), `src/config.ts`
- Test: `src/signs/library.test.ts`, `src/signs/player.test.ts`

**Interfaces:**
- Consumes: `Clip`, `validateClip`, `Lexicon`, `Figure`, `sampleClip`, `lerpFrame`, `clipDuration`, `REST_FRAME`.
- Produces:

```ts
// config.ts additions
export const BLEND_MS = 200, REST_AFTER_MS = 600, FAST_QUEUE = 8, FAST_RATE = 1.5;
// library.ts
export interface SignLibrary { lexicon: Lexicon; has(id: string): boolean; getClip(id: string): Promise<Clip | null> }
export function loadLibrary(baseUrl?: string, fetcher?: typeof fetch): Promise<SignLibrary>;  // default '/signs'
// player.ts
export interface PlayItem { clip: Clip; tokenIndex: number }
export class ClipPlayer {
  constructor(figure: Figure);
  enqueue(item: PlayItem): void;
  clear(): void;                 // empties the queue and blends to rest
  update(dtMs: number): void;    // called every tick
  readonly pending: number;      // items not yet finished
  onStart: ((tokenIndex: number) => void) | null;
  onIdle: (() => void) | null;
}
```

`build-sign-index.mjs` writes `public/signs/index.json`: the sorted ids of every `<ID>.json` in the folder other than `lexicon.json` and `index.json`. `has` answers from that index. `getClip` fetches, validates and caches; on a failed fetch or an invalid file it warns on the console once and returns null.

Player behaviour: between two clips, and from the current pose into the first clip, it blends linearly over `BLEND_MS`, then plays the clip at its own timing. When the queue has been empty for `REST_AFTER_MS` it blends to `REST_FRAME` and calls `onIdle`. While more than `FAST_QUEUE` items are pending, time runs at `FAST_RATE`. One `update` may cross several stages; leftover time carries into the next stage.

- [ ] **Step 1: Write the failing tests.** `fake()` is a `Figure` that stores every frame it is given in `seen`. `c(x0, x1)` is a 100 ms two-frame clip moving pose x from `x0` to `x1`.

```ts
test('plays a clip after blending in from rest', () => {
  const f = fake(), p = new ClipPlayer(f);
  p.enqueue({ clip: c(1, 2), tokenIndex: 0 });
  p.update(100);                                        // halfway through the 200 ms blend
  expect(last(f).pose[0][0]).toBeCloseTo((REST_FRAME.pose[0][0] + 1) / 2);
  p.update(100); p.update(50);                          // blend done, 50 ms into the clip
  expect(last(f).pose[0][0]).toBeCloseTo(1.5);
});
test('announces each item once, in order', () => {
  const p = new ClipPlayer(fake()), started: number[] = [];
  p.onStart = i => started.push(i);
  p.enqueue({ clip: c(0, 1), tokenIndex: 0 }); p.enqueue({ clip: c(1, 2), tokenIndex: 1 });
  for (let i = 0; i < 100; i++) p.update(10);
  expect(started).toEqual([0, 1]);
  expect(p.pending).toBe(0);
});
test('returns to rest and reports idle', () => {
  const f = fake(), p = new ClipPlayer(f); let idle = 0;
  p.onIdle = () => idle++;
  p.enqueue({ clip: c(1, 1), tokenIndex: 0 });
  for (let i = 0; i < 200; i++) p.update(10);
  expect(last(f).pose).toEqual(REST_FRAME.pose);
  expect(idle).toBe(1);
});
test('runs faster with a long queue', () => {
  const p = new ClipPlayer(fake());
  for (let i = 0; i < 10; i++) p.enqueue({ clip: c(0, 1), tokenIndex: i });
  p.update(210);              // 315 ms of player time at 1.5x: the blend and the first clip are done
  expect(p.pending).toBe(9);
});
test('clear empties the queue', () => {
  const p = new ClipPlayer(fake());
  p.enqueue({ clip: c(0, 1), tokenIndex: 0 }); p.enqueue({ clip: c(0, 1), tokenIndex: 1 });
  p.clear();
  expect(p.pending).toBe(0);
});
// library.test.ts, with a fake fetcher
test('getClip returns null for a missing or broken clip and keeps working', async () => {
  const lib = await loadLibrary('/signs', fakeFetch({ 'lexicon.json': lex, 'index.json': ['HELLO', 'BAD', 'GONE'],
    'HELLO.json': mkClip([mkFrame(0, 0), mkFrame(33, 1)], 'HELLO'), 'BAD.json': { nonsense: true } }));
  expect(lib.has('HELLO')).toBe(true);
  expect(lib.has('NOPE')).toBe(false);
  expect(await lib.getClip('BAD')).toBeNull();
  expect(await lib.getClip('GONE')).toBeNull();
  expect((await lib.getClip('HELLO'))!.id).toBe('HELLO');
});
```

- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 3: Implement the three files.**
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `sign library and player`.

---

### Task 11: Speech source

**Files:**
- Create: `src/speech/recogniser.ts`
- Test: `src/speech/recogniser.test.ts`

**Interfaces:**
- Consumes: `Lang`.
- Produces:

```ts
export const SPEECH_LOCALE: Record<Lang, string>;   // { en: 'en-GB', fr: 'fr-FR' }
export type SpeechError = 'unsupported' | 'permission-denied' | 'network' | 'other';
export interface SpeechSource {
  start(lang: Lang): void; stop(): void; setLang(lang: Lang): void;
  readonly active: boolean;
  onInterim: ((text: string) => void) | null;
  onFinal: ((text: string) => void) | null;
  onError: ((e: SpeechError) => void) | null;
}
export function createSpeechSource(Ctor?: new () => any): SpeechSource;  // default: window.SpeechRecognition ?? window.webkitSpeechRecognition
```

Behaviour: one recogniser object is created per source and reused. `continuous` and `interimResults` are on. Each final result calls `onFinal` with its text; the avatar signs on final results, so it starts at each short pause in speech, while `onInterim` feeds the caption at once. When the recogniser ends while active, it is started again. Recogniser errors `not-allowed` and `service-not-allowed` give `permission-denied` and turn it off; `network` gives `network` and turns it off; `no-speech` and `aborted` are ignored. With no constructor, `start` reports `unsupported`. `setLang` while active restarts in the new locale.

- [ ] **Step 1: Write the failing tests.** `Fake` is a class recording `lang`, `continuous`, `interimResults` and calls to `start`/`stop`, with static `last`, and methods `emitResult(text, isFinal)`, `emitError(code)`, `emitEnd()`.

```ts
test('reports unsupported', () => {
  const s = createSpeechSource(undefined), errs: string[] = [];
  s.onError = e => errs.push(e); s.start('en');
  expect(errs).toEqual(['unsupported']); expect(s.active).toBe(false);
});
test('starts in the right locale and passes results on', () => {
  const s = createSpeechSource(Fake), finals: string[] = [], interims: string[] = [];
  s.onFinal = t => finals.push(t); s.onInterim = t => interims.push(t);
  s.start('fr');
  expect(Fake.last.lang).toBe('fr-FR'); expect(Fake.last.continuous).toBe(true);
  Fake.last.emitResult('bon', false); Fake.last.emitResult('bonjour', true);
  expect(interims).toEqual(['bon']); expect(finals).toEqual(['bonjour']);
});
test('restarts when the browser ends it', () => {
  const s = createSpeechSource(Fake); s.start('en');
  Fake.last.emitEnd();
  expect(Fake.last.starts).toBe(2);
  s.stop(); Fake.last.emitEnd();
  expect(Fake.last.starts).toBe(2);
});
test('stops on a refused microphone or lost network', () => {
  for (const [code, want] of [['not-allowed', 'permission-denied'], ['network', 'network']]) {
    const s = createSpeechSource(Fake), errs: string[] = [];
    s.onError = e => errs.push(e); s.start('en');
    Fake.last.emitError(code); Fake.last.emitEnd();
    expect(errs).toEqual([want]); expect(s.active).toBe(false); expect(Fake.last.starts).toBe(1);
  }
});
test('ignores silence', () => {
  const s = createSpeechSource(Fake), errs: string[] = [];
  s.onError = e => errs.push(e); s.start('en');
  Fake.last.emitError('no-speech'); Fake.last.emitEnd();
  expect(errs).toEqual([]); expect(s.active).toBe(true);
});
test('setLang restarts in the new language', () => {
  const s = createSpeechSource(Fake); s.start('en'); s.setLang('fr');
  Fake.last.emitEnd();
  expect(Fake.last.lang).toBe('fr-FR'); expect(s.active).toBe(true);
});
```

- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `src/speech/recogniser.ts`.**
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `speech source`.

---

### Task 12: Speak screen

**Files:**
- Create: `src/pages/speak.ts`
- Modify: `index.html`
- Test: `src/pages/speak.test.ts`

**Interfaces:**
- Consumes: `SignLibrary`, `ClipPlayer`, `SpeechSource`, `textToSigns`, `FIGURE_KIND`, `createStage`, `createStickFigure`, `loadVrmFigure`.
- Produces:

```ts
export interface SpeakView { tokens: string[]; active: number | null; heard: string; status: StatusKey | null; lang: Lang; listening: boolean }
export type StatusKey = 'unsupported' | 'permission-denied' | 'network' | 'other';
export function createSpeakController(deps: { library: SignLibrary; player: ClipPlayer; speech: SpeechSource },
  onChange: (view: SpeakView) => void): {
  submitText(text: string): Promise<void>;   // queues the signs; adds to the caption while signs are still playing, starts a new caption once the player is idle
  toggleMic(): void; setLang(lang: Lang): void; clear(): void;
};
export const STRINGS: Record<Lang, Record<string, string>>;
```

A `spell` token queues one clip per id, all with that token's index. A clip that comes back null is skipped. `view.tokens` is each token's `text`; the page does not draw tokens with empty text. `view.active` follows the player's `onStart`, pointing at the last token with text at or before the one playing, and becomes null on `onIdle`. A token index counts from the start of the current caption. `view.heard` shows interim speech.

The screen, top to bottom: avatar; `heard` in grey; the caption, tokens in a row with the active one highlighted; status line; a text box with a "Sign it" button; a row with the microphone button, an `EN | FR` switch and a clear button; two lines of small print. The typed text box works whether or not speech is available.

Copy (`STRINGS`), English then French:

| Key | en | fr |
|---|---|---|
| `mic-on` | Start listening | Commencer à écouter |
| `mic-off` | Stop listening | Arrêter d'écouter |
| `sign-it` | Sign it | Signer |
| `type-here` | Or type here | Ou écrivez ici |
| `clear` | Clear | Effacer |
| `unsupported` | This browser cannot listen. Type your words instead. | Ce navigateur ne peut pas écouter. Écrivez vos mots. |
| `permission-denied` | The microphone is blocked. Allow it in the browser settings, or type your words. | Le micro est bloqué. Autorisez-le dans les réglages du navigateur, ou écrivez vos mots. |
| `network` | Listening needs an internet connection. Type your words instead. | L'écoute a besoin d'une connexion internet. Écrivez vos mots. |
| `other` | Listening stopped. Try again. | L'écoute s'est arrêtée. Réessayez. |
| `privacy` | Your speech is sent to Google to be turned into text. | Votre voix est envoyée à Google pour être transformée en texte. |
| `notice` | Demo. Signs were recorded by a hearing learner and have not been checked by deaf signers. This does not replace an interpreter. | Démo. Les signes ont été enregistrés par un apprenant entendant et n'ont pas été vérifiés par des personnes sourdes. Ceci ne remplace pas un interprète. |

- [ ] **Step 1: Write the failing tests.** `lib` is a fake `SignLibrary` over the real lexicon whose `getClip` returns a two-frame clip, or null for ids in `broken`; `player` records enqueued items; `speech` is a fake `SpeechSource`.

```ts
test('typed text queues signs and fills the caption', async () => {
  await ctl.submitText('hello Teddy');
  expect(view.tokens).toEqual(['hello', 'teddy']);
  expect(player.items.map(i => [i.clip.id, i.tokenIndex])).toEqual(
    [['HELLO', 0], ['LETTER-T', 1], ['LETTER-E', 1], ['LETTER-D', 1], ['LETTER-D', 1], ['LETTER-Y', 1]]);
});
test('a broken clip is skipped and the rest still play', async () => {
  broken.add('HELLO');
  await ctl.submitText('hello friend');
  expect(player.items.map(i => i.clip.id)).toEqual(['FRIEND']);
});
test('final speech is signed in the chosen language', async () => {
  ctl.setLang('fr'); ctl.toggleMic();
  speech.emitFinal('merci'); await flush();          // flush waits one macrotask
  expect(player.items.map(i => i.clip.id)).toEqual(['THANK-YOU']);
  expect(view.listening).toBe(true);
});
test('a second sentence joins the caption while the first is still playing', async () => {
  await ctl.submitText('yes'); await ctl.submitText('no');
  expect(view.tokens).toEqual(['yes', 'no']);
  expect(player.items.map(i => i.tokenIndex)).toEqual([0, 1]);
  player.onIdle!(); await ctl.submitText('hello');
  expect(view.tokens).toEqual(['hello']);
});
test('a two-sign phrase highlights its one caption entry', async () => {
  await ctl.submitText('my name is Teddy');
  expect(view.tokens).toEqual(['my name is', '', 'teddy']);
  player.onStart!(1); expect(view.active).toBe(0);
});
test('a speech error shows a message and typing still works', async () => {
  ctl.toggleMic(); speech.emitError('unsupported');
  expect(view.status).toBe('unsupported'); expect(view.listening).toBe(false);
  await ctl.submitText('yes');
  expect(player.items.map(i => i.clip.id)).toEqual(['YES']);
});
test('the caption follows the player', async () => {
  await ctl.submitText('yes no');
  player.onStart!(1); expect(view.active).toBe(1);
  player.onIdle!(); expect(view.active).toBeNull();
});
test('clear empties the player and the caption', async () => {
  await ctl.submitText('yes'); ctl.clear();
  expect(player.cleared).toBe(1); expect(view.tokens).toEqual([]);
});
test('every string exists in both languages', () =>
  expect(Object.keys(STRINGS.fr).sort()).toEqual(Object.keys(STRINGS.en).sort()));
```

- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 3: Implement the controller and the page.** The page picks the figure from `FIGURE_KIND`.
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: See it on the laptop.** `pnpm run dev`; type `hello yes no`; the avatar signs the three trial clips in order and the caption highlight follows. Press the microphone, say "thank you"; it is signed. Switch to FR, say "merci"; it is signed.
- [ ] **Step 6: See it on a phone (OWNER STEP).** Connect an Android phone by USB, turn on USB debugging, and use `chrome://inspect` port forwarding for port 5173. Open `localhost:5173` in Chrome on the phone and repeat Step 5. Note the frame rate by eye; report it if the avatar stutters.
- [ ] **Step 7: Commit** `speak screen`.

---

### Task 13: Record the first sign list (OWNER STEP)

**Files:**
- Create: 86 clips in `public/signs/`
- Test: `src/signs/library-complete.test.ts`

- [ ] **Step 1: Write the failing test.** It reads `public/signs/` from disk.

```ts
test('every sign, letter and digit has a valid clip', () => {
  const wanted = [...lex.signs, ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(l => `LETTER-${l}`),
                  ...'0123456789'.split('').map(d => `NUM-${d}`)];
  const missing = wanted.filter(id => {
    try { validateClip(JSON.parse(readFileSync(`public/signs/${id}.json`, 'utf8'))); return false; } catch { return true; }
  });
  expect(missing).toEqual([]);
});
```

- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL, listing the 76 ids not yet recorded.
- [ ] **Step 3:** The owner records the missing clips in the clip maker, copying an online ASL dictionary, trimming each so it starts and ends with the hands in signing position.
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5:** Say or type each of these and watch the whole sentence: "Hello, my name is Teddy", "Where is the meeting room?", "Bonjour, je m'appelle Teddy", "Où sont les toilettes ?". Re-record any sign that does not match its dictionary entry.
- [ ] **Step 6: Commit** `first sign list`.
