import { Quaternion, Vector3 } from 'three';
import { lerpFrame, roundClip } from '../clip/process';
import { POSE, type Clip, type ClipSource, type Frame, type Vec3 } from '../clip/types';
import { bendElbow } from '../figure/fit';
import { basisRotation } from '../figure/retarget';

/** What one hand does at one moment. Whatever is left out stays as it was. */
export interface HandPlace {
  /** 21 points relative to the wrist. */
  shape?: Vec3[];
  /** Where the wrist is, in avatar space. */
  at?: Vec3;
  /** Which way the fingers and the thumb side of the hand point. */
  forward?: Vec3;
  thumbSide?: Vec3;
}

const FPS = 30;
/** Arm lengths of the person that REST_FRAME describes. */
const UPPER_ARM = 0.27;
const LOWER_ARM = 0.25;
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vec = (v: Vec3) => new Vector3(...v);

/** The frame with one hand put somewhere else. The elbow follows. */
export function place(frame: Frame, side: 'left' | 'right', { shape, at, forward, thumbSide }: HandPlace): Frame {
  let hand = shape ?? frame[side];
  if (hand && (forward || thumbSide)) {
    const now = { forward: minus(hand[9], hand[0]), across: minus(hand[5], hand[17]) };
    const turn = new Quaternion(...basisRotation(now, { forward: forward ?? now.forward, across: thumbSide ?? now.across }));
    hand = hand.map(p => vec(p).applyQuaternion(turn).toArray() as Vec3);
  }
  const pose = [...frame.pose];
  if (at) {
    const [s, e, w] = side === 'left'
      ? [POSE.L_SHOULDER, POSE.L_ELBOW, POSE.L_WRIST]
      : [POSE.R_SHOULDER, POSE.R_ELBOW, POSE.R_WRIST];
    const shoulder = vec(pose[s]);
    const outward = shoulder.clone().add(new Vector3(side === 'left' ? 0.15 : -0.15, -0.25, 0.02));
    const arm = bendElbow(shoulder, vec(at), outward, UPPER_ARM, LOWER_ARM);
    pose[e] = arm.elbow.toArray() as Vec3;
    pose[w] = arm.wrist.toArray() as Vec3;
  }
  return { ...frame, pose, [side]: hand };
}

/** A clip that moves through the given moments, starting and stopping gently at each. */
export function buildClip(id: string, keys: { ms: number; frame: Frame }[], source: ClipSource): Clip {
  const step = 1000 / FPS;
  const frames: Frame[] = [];
  const end = keys[keys.length - 1].ms;
  for (let t = 0; t <= end + 0.01; t += step) {
    const next = Math.max(1, keys.findIndex(k => k.ms >= t - 0.01));
    const [a, b] = [keys[next - 1], keys[next]];
    const k = Math.min(1, (t - a.ms) / (b.ms - a.ms));
    frames.push({ ...lerpFrame(a.frame, b.frame, (1 - Math.cos(k * Math.PI)) / 2), t });
  }
  return roundClip({ version: 1, id, fps: FPS, frames, source });
}
