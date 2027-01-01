import { Group } from 'three';
import type { Frame } from '../clip/types';
import type { Face } from '../signs/face';
import type { Figure } from './types';

/** A figure that can be exchanged for another one while it is signing. */
export function createSwapFigure(first: Figure): Figure & { use(next: Figure): void } {
  const object = new Group();
  object.add(first.object);
  let current = first;
  let last: Frame | null = null;
  let lastFace: Face | null = null;
  return {
    object,
    applyFrame(frame) {
      last = frame;
      current.applyFrame(frame);
    },
    setFace(face) {
      lastFace = face;
      current.setFace?.(face);
    },
    update: dtMs => current.update?.(dtMs),
    use(next) {
      if (lastFace) next.setFace?.(lastFace);
      if (last) next.applyFrame(last);
      object.remove(current.object);
      current.dispose();
      current = next;
      object.add(next.object);
    },
    dispose: () => current.dispose(),
  };
}
