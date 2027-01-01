// Downloads the MediaPipe tracking models and copies the MediaPipe wasm files into public/.
import { cp, mkdir, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const models = path.join(root, 'public/models');
const base = 'https://storage.googleapis.com/mediapipe-models';
const files = {
  'pose_landmarker_full.task': `${base}/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task`,
  'hand_landmarker.task': `${base}/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task`,
};

await mkdir(models, { recursive: true });
await Promise.all(Object.entries(files).map(async ([name, url]) => {
  const target = path.join(models, name);
  const size = await stat(target).then(s => s.size, () => 0);
  if (size > 1_000_000) return console.log(`${name}: already here (${size} bytes)`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  if (data.length < 1_000_000) throw new Error(`${name}: only ${data.length} bytes`);
  await writeFile(target, data);
  console.log(`${name}: ${data.length} bytes`);
}));

const wasm = path.join(root, 'node_modules/@mediapipe/tasks-vision/wasm');
await cp(wasm, path.join(root, 'public/wasm'), {
  recursive: true,
  filter: src => !path.basename(src).startsWith('mask_tracker'),
});
console.log('wasm copied');
