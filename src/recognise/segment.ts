import { POSE, type Frame } from '../clip/types';

/** A wrist this far above the hips, with its hand in view, is signing. */
const SIGNING_HEIGHT = 0.1;
/** The hands must be down or gone this long before a sign is over. */
const PAUSE_MS = 250;
const SHORTEST_MS = 200;
/** Nobody holds one sign this long: cut it, so that the app answers. */
const LONGEST_MS = 6000;

const raised = (f: Frame) =>
  (f.right !== null && f.pose[POSE.R_WRIST][1] > SIGNING_HEIGHT)
  || (f.left !== null && f.pose[POSE.L_WRIST][1] > SIGNING_HEIGHT);

/** Cuts the stream from the camera into signs: each lasts from hands up to hands down. */
export function createSegmenter() {
  let sign: Frame[] = [];
  let lastRaised = 0;
  return {
    get signing() { return sign.length > 1; },
    /** The frames of a sign, in the picture in which it turns out to be over; otherwise null. */
    push(frame: Frame): Frame[] | null {
      if (raised(frame)) {
        sign.push(frame);
        lastRaised = frame.t;
        if (frame.t - sign[0].t < LONGEST_MS) return null;
      } else if (!sign.length || frame.t - lastRaised < PAUSE_MS) return null;
      const done = sign;
      sign = [];
      return done[done.length - 1].t - done[0].t >= SHORTEST_MS ? done : null;
    },
    reset() { sign = []; },
  };
}
