import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { mkClip, mkFrame } from '../src/test-helpers';
import { missingSigns } from './missing-signs';
import { saveClip } from './save-clip';

test('missingSigns lists signs, letters and digits without a valid clip', () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'clips-'));
  try {
    const signs = ['HELLO', 'YES'];
    expect(missingSigns(tmp, signs)).toHaveLength(2 + 26 + 10);
    saveClip(tmp, mkClip([mkFrame(0, 0), mkFrame(33, 1)], 'HELLO'));
    writeFileSync(path.join(tmp, 'LETTER-A.json'), '{"broken": true}');
    const missing = missingSigns(tmp, signs);
    expect(missing).not.toContain('HELLO');
    expect(missing).toEqual(expect.arrayContaining(['YES', 'LETTER-A', 'NUM-0']));
  } finally {
    rmSync(tmp, { recursive: true });
  }
});
