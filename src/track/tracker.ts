import { FilesetResolver, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Frame } from '../clip/types';
import { buildFrame } from './convert';

/** Slow enough that the video does not reach the next frame in the moment it takes to pause. */
const PLAYBACK_RATE = 0.25;

export interface Tracker {
  track(video: HTMLVideoElement, onProgress?: (fraction: number) => void): Promise<Frame[]>;
  close(): void;
}

export async function createTracker(): Promise<Tracker> {
  const fileset = await FilesetResolver.forVisionTasks('/wasm');
  const load = async (delegate: 'GPU' | 'CPU') => {
    const pose = await PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: '/models/pose_landmarker_full.task', delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
    const hands = await HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: '/models/hand_landmarker.task', delegate },
      runningMode: 'VIDEO',
      numHands: 2,
    });
    return { pose, hands };
  };
  const { pose, hands } = await load('GPU').catch(error => {
    console.warn('Tracking on the graphics chip failed, using the processor', error);
    return load('CPU');
  });
  // MediaPipe needs timestamps that only ever increase, across every video this tracker sees.
  let clockBase = 0;

  return {
    track: (video, onProgress) => new Promise((resolve, reject) => {
      const frames: Frame[] = [];
      let latest = -1;
      let pending = 0;
      const finish = () => {
        video.cancelVideoFrameCallback(pending);
        video.removeEventListener('ended', onEnded);
        video.removeEventListener('error', onFailed);
        video.playbackRate = 1;
        clockBase += Math.max(latest, 0) + 1000;
      };
      const onEnded = () => { finish(); onProgress?.(1); resolve(frames); };
      const fail = (error: unknown) => { finish(); reject(error); };
      const onFailed = () => fail(new Error('The video could not be played'));
      const onFrame: VideoFrameRequestCallback = (_now, { mediaTime }) => {
        const t = mediaTime * 1000;
        // Detection can take longer than a frame lasts, and half a minute the first time.
        video.pause();
        try {
          if (t > latest) {
            latest = t;
            const p = pose.detectForVideo(video, clockBase + t);
            const h = hands.detectForVideo(video, clockBase + t);
            const frame = buildFrame(t, p.worldLandmarks[0], p.landmarks[0],
              h.worldLandmarks.map((world, i) => ({ world, image: h.landmarks[i] })));
            if (frame) frames.push(frame);
            if (Number.isFinite(video.duration)) onProgress?.(Math.min(1, mediaTime / video.duration));
          }
          // play() on a video that has ended would start it again from the beginning.
          if (video.ended || t < latest) return onEnded();
          pending = video.requestVideoFrameCallback(onFrame);
          video.play().catch(fail);
        } catch (error) {
          fail(error);
        }
      };
      video.addEventListener('ended', onEnded);
      video.addEventListener('error', onFailed);
      video.muted = true;
      video.loop = false;
      video.currentTime = 0;
      video.playbackRate = PLAYBACK_RATE;
      pending = video.requestVideoFrameCallback(onFrame);
      video.play().catch(fail);
    }),
    close() { pose.close(); hands.close(); },
  };
}
