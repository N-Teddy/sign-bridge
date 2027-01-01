import type { Object3D } from 'three';
import type { Frame } from '../clip/types';

/** Something on the stage that can take a tracked pose. Its hips stay at the world origin. */
export interface Figure {
  readonly object: Object3D;
  applyFrame(frame: Frame): void;
  dispose(): void;
}
