// Run "pnpm learn-signs <folder>" to write public/recognise/people.json, the examples the camera compares with.
// The folder holds tracked videos named <train|test>__<SIGN>__<person>-<anything>.json, each {"frames": [...]}.
// "test" videos are never learned from: they show how often the app is right about people it has not seen.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import type { Clip, Frame } from '../src/clip/types.ts';

const folder = process.argv[2];
if (!folder) throw new Error('Which folder holds the tracked videos?');
const vite = await createServer({
  configFile: false, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null }, cacheDir: 'node_modules/.vite-learn-signs',
});
const match = await vite.ssrLoadModule('/src/recognise/match.ts') as typeof import('../src/recognise/match');
const { createSegmenter } = await vite.ssrLoadModule('/src/recognise/segment.ts') as typeof import('../src/recognise/segment');
await vite.close();

const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
/** The longest sign in a video, cut out as the live camera does it. */
function cut(frames: Frame[]): Frame[] {
  const segmenter = createSegmenter();
  const last = frames[frames.length - 1];
  const handsDown = last ? [{ ...last, t: last.t + 400, left: null, right: null }] : [];
  const signs = [...frames, ...handsDown].map(f => segmenter.push(f)).filter(s => s !== null);
  return signs.reduce((a, b) => (b.length > a.length ? b : a), [] as Frame[]);
}

const videos = readdirSync(folder).filter(f => f.endsWith('.json')).map(f => {
  const [set, id, rest] = f.replace('.json', '').split('__');
  return { set, id, person: rest.split('-')[0], sign: match.prepareSign(cut(read(path.join(folder, f)).frames)) };
});
const learned = videos.flatMap(v => (v.set === 'train' && v.sign ? [{ ...v, sign: v.sign }] : []));
const dictionary = (read('public/signs/lexicon.json').signs as string[])
  .map(id => ({ id, sign: match.prepareSign((read(`public/signs/${id}.json`) as Clip).frames)! }));

/** Each sign's rank among all signs, counted from 1, and how far the best one was. */
type Example = { id: string; sign: NonNullable<ReturnType<typeof match.prepareSign>> };
function check(name: string, asked: Example[], examples: (q: Example) => Example[], scale: Example[]) {
  const learnedScale = match.learnScale(scale);
  const matchers = new Map<string, ReturnType<typeof match.createMatcher>>();
  const results = asked.map(q => {
    const known = examples(q);
    const key = known.length + known.map(k => k.id).join();
    if (!matchers.has(key)) matchers.set(key, match.createMatcher(known, learnedScale));
    const ranked = matchers.get(key)!(q.sign);
    return { rank: ranked.findIndex(r => r.id === q.id) + 1, best: ranked[0] };
  });
  const share = (n: number) => `${n}/${asked.length} (${Math.round(100 * n / asked.length)}%)`;
  console.log(`${name}: right ${share(results.filter(r => r.rank === 1).length)}, in the first three ${share(results.filter(r => r.rank > 0 && r.rank <= 3).length)}`);
  for (const limit of [0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.8]) {
    const answered = results.filter(r => r.best.distance <= limit);
    console.log(`  answering only below ${limit}: ${share(answered.length)} answered, ${answered.filter(r => r.rank === 1).length} of them right`);
  }
}

const fresh = videos.flatMap(v => (v.set === 'test' && v.sign ? [{ ...v, sign: v.sign }] : []));
if (process.argv.includes('--practice')) {
  // For choosing settings: some of the people it learns from are held back instead.
  const people = [...new Set(learned.map(l => l.person))].sort();
  const held = new Set(people.filter((_, i) => i % 4 === 0));
  const [asked, rest] = [learned.filter(l => held.has(l.person)), learned.filter(l => !held.has(l.person))];
  check('Practice', asked, () => [...dictionary, ...rest], rest);
  check('...signing something it does not know', asked, q => [...dictionary, ...rest].filter(l => l.id !== q.id), rest);
}
if (process.argv.includes('--test')) {
  check('People it has never seen', fresh, () => [...dictionary, ...learned], learned);
  check('...with only the dictionary example of the sign', fresh, q => [...dictionary, ...learned.filter(l => l.id !== q.id)], learned);
  check('...signing something it does not know', fresh, q => [...dictionary, ...learned].filter(l => l.id !== q.id), learned);
}

mkdirSync('public/recognise', { recursive: true });
const out = JSON.stringify({
  source: { dataset: 'PopSign ASL v1.0', link: 'https://signdata.cc.gatech.edu', licence: 'CC BY 4.0' },
  scale: match.learnScale(learned).map(row => row.map(v => Number(v.toPrecision(4)))),
  signs: learned.map(({ id, sign }) => ({ id, sign: match.packSign(sign) })),
});
writeFileSync('public/recognise/people.json', out);
console.log(`${learned.length} examples from ${new Set(learned.map(l => l.person)).size} people, ${Math.round(out.length / 1024)} KB`);
