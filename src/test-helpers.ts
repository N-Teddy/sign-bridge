import { HAND_POINTS, POSE_POINTS, type Clip, type Frame, type Vec3 } from './clip/types';

const hand = (x: number): Vec3[] => Array.from({ length: HAND_POINTS }, (_, i) => [i === 0 ? 0 : x, 0, 0]);

export function mkFrame(t: number, x: number, hands: { left?: boolean; right?: boolean } = {}): Frame {
  return {
    t,
    pose: Array.from({ length: POSE_POINTS }, () => [x, 0, 0]),
    left: hands.left ? hand(x) : null,
    right: hands.right ? hand(x) : null,
  };
}

export function mkClip(frames: Frame[], id = 'TEST'): Clip {
  return { version: 1, id, fps: 30, frames, source: { kind: 'own-recording', signer: 'Tester', consent: true } };
}
