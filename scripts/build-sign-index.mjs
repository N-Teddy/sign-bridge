// Lists the recorded clips in public/signs/index.json, so a built app knows which signs it has.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listClips } from './save-clip.ts';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/signs');
const ids = listClips(dir);
writeFileSync(path.join(dir, 'index.json'), JSON.stringify(ids));
console.log(`${ids.length} sign clips`);
