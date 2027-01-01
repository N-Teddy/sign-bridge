// Run "pnpm build-signs" to make the signs that no video shows well, from a handshape and a movement.
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import type { Clip, Frame, Vec3 } from '../src/clip/types.ts';
import { saveClip } from './save-clip.ts';

const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const vite = await createServer({
  configFile: false, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null }, cacheDir: 'node_modules/.vite-build-signs',
});
const { buildClip, place } = await vite.ssrLoadModule('/src/signs/build.ts') as typeof import('../src/signs/build');

const source = (entry: number) => ({
  kind: 'built' as const, signer: 'rules', consent: false, dataset: 'ASL Signbank',
  link: `https://aslsignbank.com/dictionary/gloss/${entry}.html`, licence: 'CC BY-NC-SA 4.0',
});

// NIGHT: the bent hand comes down on the back of the other wrist, twice, like the sun behind the horizon.
const hold: Frame = read('scripts/night-hold.json');
const wrist = hold.pose[6];
const lifted = (by: number): Frame => place(hold, 'right', { at: [wrist[0], wrist[1] + by, wrist[2]] });
saveClip('public/signs', buildClip('NIGHT', [
  { ms: 0, frame: lifted(0.08) }, { ms: 200, frame: lifted(0) }, { ms: 340, frame: lifted(0.045) },
  { ms: 480, frame: lifted(0) }, { ms: 700, frame: lifted(0) },
], source(1330)), true);

// THERE: the pointing hand of YOU, aimed away to the side instead of at the other person.
// The forearm points the same way, so the wrist stays straight.
const you: Clip = read('public/signs/YOU.json');
const pointing = you.frames[Math.floor(you.frames.length / 2)];
const aim: Vec3 = [-0.7, 0.35, 0.6];
const point = (at: Vec3): Frame =>
  place({ ...pointing, left: null }, 'right', { at, forward: aim, thumbSide: [0.3, 0.9, -0.2] });
saveClip('public/signs', buildClip('THERE', [
  { ms: 0, frame: point([-0.28, 0.27, 0.2]) }, { ms: 250, frame: point([-0.45, 0.33, 0.24]) },
  { ms: 650, frame: point([-0.45, 0.33, 0.24]) },
], source(1712)), true);

await vite.close();
console.log('Built NIGHT and THERE');
