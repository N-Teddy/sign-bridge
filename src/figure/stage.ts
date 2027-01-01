import { AmbientLight, DirectionalLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { Figure } from './types';

export interface Stage {
  add(f: Figure): void;
  remove(f: Figure): void;
  onTick(cb: (dtMs: number) => void): void;
  /** Drawing competes with tracking for the graphics chip, so it can be switched off. */
  setRunning(on: boolean): void;
  dispose(): void;
}

/** After the tab was hidden, carry on from where the signing was instead of jumping ahead. */
const MAX_STEP_MS = 100;
const FIELD_OF_VIEW = 40;
const CAMERA_DISTANCE = 1.5;
/** Metres that must fit across the picture, so a narrow phone screen does not cut off the hands. */
const MIN_WIDTH = 0.9;

export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new Scene();
  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.05, 20);
  camera.position.set(0, 0.3, CAMERA_DISTANCE);
  camera.lookAt(0, 0.3, 0);
  const sun = new DirectionalLight(0xffffff, 2);
  sun.position.set(0.5, 1.5, 2);
  scene.add(sun, new AmbientLight(0xffffff, 1.2));

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const needed = 2 * Math.atan(MIN_WIDTH / camera.aspect / 2 / CAMERA_DISTANCE) * 180 / Math.PI;
    camera.fov = Math.max(FIELD_OF_VIEW, needed);
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const ticks: ((dtMs: number) => void)[] = [];
  let last = performance.now();
  const draw = () => {
    const now = performance.now();
    const dt = Math.min(now - last, MAX_STEP_MS);
    last = now;
    for (const cb of ticks) cb(dt);
    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(draw);

  return {
    add: f => { scene.add(f.object); },
    remove: f => { scene.remove(f.object); },
    onTick: cb => { ticks.push(cb); },
    setRunning: on => { renderer.setAnimationLoop(on ? draw : null); },
    dispose() {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      renderer.dispose();
    },
  };
}
