import {
  BufferGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import { REST_FRAME } from '../clip/rest';
import { POSE, type Frame, type Vec3 } from '../clip/types';
import type { Figure } from './types';

export const HAND_SEGMENTS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];
const FINGERTIPS = [4, 8, 12, 16, 20];
const MID_SHOULDERS = 9;
const BODY_SEGMENTS: [number, number][] = [
  [POSE.L_SHOULDER, POSE.R_SHOULDER],
  [POSE.L_SHOULDER, POSE.L_ELBOW], [POSE.R_SHOULDER, POSE.R_ELBOW],
  [POSE.L_ELBOW, POSE.L_WRIST], [POSE.R_ELBOW, POSE.R_WRIST],
  [POSE.L_SHOULDER, POSE.L_HIP], [POSE.R_SHOULDER, POSE.R_HIP],
  [POSE.L_HIP, POSE.R_HIP],
  [MID_SHOULDERS, POSE.NOSE],
];

const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export function stickGeometry(frame: Frame): { points: Vec3[]; segments: [number, number][] } {
  const l = frame.pose[POSE.L_SHOULDER];
  const r = frame.pose[POSE.R_SHOULDER];
  const points: Vec3[] = [...frame.pose, l.map((v, i) => (v + r[i]) / 2) as Vec3];
  const segments = [...BODY_SEGMENTS];
  for (const [hand, wrist] of [[frame.left, POSE.L_WRIST], [frame.right, POSE.R_WRIST]] as const) {
    if (!hand) continue;
    const base = points.length;
    points.push(...hand.map(p => plus(p, frame.pose[wrist])));
    segments.push(...HAND_SEGMENTS.map(([a, b]): [number, number] => [a + base, b + base]));
  }
  return { points, segments };
}

export function createStickFigure(): Figure {
  const object = new Group();
  const lineGeometry = new BufferGeometry();
  const lineMaterial = new LineBasicMaterial({ color: 0x1f6feb });
  const lines = new LineSegments(lineGeometry, lineMaterial);
  lines.frustumCulled = false;
  const ballMaterial = new MeshStandardMaterial({ color: 0x1f6feb });
  const headGeometry = new SphereGeometry(0.09, 24, 16);
  const tipGeometry = new SphereGeometry(0.008, 10, 8);
  const head = new Mesh(headGeometry, ballMaterial);
  const tips = Array.from({ length: FINGERTIPS.length * 2 }, () => new Mesh(tipGeometry, ballMaterial));
  object.add(lines, head, ...tips);

  const figure: Figure = {
    object,
    applyFrame(frame) {
      const { points, segments } = stickGeometry(frame);
      lineGeometry.setAttribute('position',
        new Float32BufferAttribute(segments.flatMap(([a, b]) => [...points[a], ...points[b]]), 3));
      head.position.set(...points[POSE.NOSE]);
      tips.forEach((tip, i) => {
        const left = i < FINGERTIPS.length;
        const hand = left ? frame.left : frame.right;
        tip.visible = hand !== null;
        if (hand) {
          tip.position.set(...plus(hand[FINGERTIPS[i % FINGERTIPS.length]],
            frame.pose[left ? POSE.L_WRIST : POSE.R_WRIST]));
        }
      });
    },
    dispose() {
      for (const x of [lineGeometry, lineMaterial, ballMaterial, headGeometry, tipGeometry]) x.dispose();
    },
  };
  figure.applyFrame(REST_FRAME);
  return figure;
}
