// Run "pnpm missing-signs" to see which clips still have to be recorded.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { validateClip } from '../src/clip/types.ts';

const ALPHABET = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(l => `LETTER-${l}`);
const DIGITS = [...'0123456789'].map(d => `NUM-${d}`);

export function missingSigns(dir: string, signs: string[]): string[] {
  return [...signs, ...ALPHABET, ...DIGITS].filter(id => {
    try {
      return validateClip(JSON.parse(readFileSync(path.join(dir, `${id}.json`), 'utf8'))).id !== id;
    } catch {
      return true;
    }
  });
}

if (process.argv[1]?.endsWith('missing-signs.ts')) {
  const { signs } = JSON.parse(readFileSync('public/signs/lexicon.json', 'utf8'));
  const missing = missingSigns('public/signs', signs);
  console.log(missing.length ? `${missing.length} clips to record:\n${missing.join(' ')}` : 'Every sign has a clip.');
}
