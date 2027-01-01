import type { Object3D } from 'three';
import type { Face } from '../signs/face';
import type { Frame } from '../clip/types';

/** Something on the stage that can take a tracked pose. Its hips stay at the world origin. */
export interface Figure {
  readonly object: Object3D;
  applyFrame(frame: Frame): void;
  /** Figures without a face leave these two out. */
  setFace?(face: Face): void;
  /** Lets time pass, for what moves on its own: blinking, breathing, hair. Call it once per picture. */
  update?(dtMs: number): void;
  dispose(): void;
}
