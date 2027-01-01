import { FilesetResolver, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Frame } from '../clip/types';
import { buildFrame } from './convert';

const MIDDLE_SIZE = 720;

function middleSquare(video: HTMLVideoElement): () => HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = MIDDLE_SIZE;
  const g = canvas.getContext('2d')!;
  const side = Math.min(video.videoWidth, video.videoHeight);
  const [x, y] = [(video.videoWidth - side) / 2, (video.videoHeight - side) / 2];
  return () => {
    g.drawImage(video, x, y, side, side, 0, 0, MIDDLE_SIZE, MIDDLE_SIZE);
    return canvas;
  };
}

/** Slow enough that the video does not reach the next frame in the moment it takes to pause. */
const PLAYBACK_RATE = 0.25;

export interface Tracker {
  /** With `middle`, only the middle square of a wide video is looked at, so the hands are larger and found more often. */
  track(video: HTMLVideoElement, onProgress?: (fraction: number) => void, middle?: boolean): Promise<Frame[]>;
  /** Reads the picture a camera shows right now, which takes about a tenth of a second. Null when nobody is in it. */
  look(camera: HTMLVideoElement): Frame | null;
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
  const detect = (image: HTMLVideoElement | HTMLCanvasElement, t: number): Frame | null => {
    const p = pose.detectForVideo(image, clockBase + t);
    const h = hands.detectForVideo(image, clockBase + t);
    return buildFrame(t, p.worldLandmarks[0], p.landmarks[0],
      h.worldLandmarks.map((world, i) => ({ world, image: h.landmarks[i] })));
  };
  const started = performance.now();

  return {
    track: (video, onProgress, middle) => new Promise((resolve, reject) => {
      const picture = middle ? middleSquare(video) : () => video;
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
      // A frame can arrive, and pause the video, before play() has finished. That is not a failure.
      const play = () => video.play().catch(error => { if (error.name !== 'AbortError') fail(error); });
      const onFailed = () => fail(new Error('The video could not be played'));
      const onFrame: VideoFrameRequestCallback = (_now, { mediaTime }) => {
        const t = mediaTime * 1000;
        // Detection can take longer than a frame lasts, and half a minute the first time.
        video.pause();
        try {
          if (t > latest) {
            latest = t;
            const frame = detect(picture(), t);
            if (frame) frames.push(frame);
            if (Number.isFinite(video.duration)) onProgress?.(Math.min(1, mediaTime / video.duration));
          }
          // play() on a video that has ended would start it again from the beginning.
          if (video.ended || t < latest) return onEnded();
          pending = video.requestVideoFrameCallback(onFrame);
          play();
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
      play();
    }),
    look: camera => detect(camera, performance.now() - started),
    close() { pose.close(); hands.close(); },
  };
}
