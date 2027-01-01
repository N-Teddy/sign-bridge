// Lists the recorded clips in public/signs/index.json, so the app knows which signs it has.
import { readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/signs');
const ids = readdirSync(dir)
  .filter(f => /^[A-Z0-9-]+\.json$/.test(f))
  .map(f => f.replace(/\.json$/, ''))
  .sort();
writeFileSync(path.join(dir, 'index.json'), JSON.stringify(ids));
console.log(`${ids.length} sign clips`);
