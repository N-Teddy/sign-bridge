import type { Frame } from './types';

/** Standing with arms at the sides; what a figure shows when it is not signing. */
export const REST_FRAME: Frame = {
  t: 0,
  pose: [
    [0, 0.65, 0.05], [0.18, 0.45, 0], [-0.18, 0.45, 0], [0.2, 0.18, 0], [-0.2, 0.18, 0],
    [0.2, -0.07, 0.03], [-0.2, -0.07, 0.03], [0.1, 0, 0], [-0.1, 0, 0],
  ],
  left: null,
  right: null,
};
