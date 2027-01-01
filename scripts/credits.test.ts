import { readFileSync } from 'node:fs';
import path from 'node:path';
import { mkClip, mkFrame } from '../src/test-helpers';
import type { Clip } from '../src/clip/types';
import { creditsHtml } from './credits';
import { listClips } from './save-clip';

const dataset = (id: string, link: string, name = 'ASL Signbank'): Clip => ({
  ...mkClip([mkFrame(0, 0), mkFrame(33, 1)], id),
  source: { kind: 'dataset', signer: 'x', consent: false, dataset: name, link, licence: 'CC BY-NC-SA 4.0' },
});

test('every sign links to the video it was traced from, with the licence', () => {
  const html = creditsHtml([dataset('HELLO', 'https://a.org/1'), dataset('NIGHT', 'https://b.org/2', 'PopSign')]);
  expect(html).toContain('<a href="https://a.org/1">HELLO</a>');
  expect(html).toContain('<a href="https://b.org/2">NIGHT</a>');
  expect(html).toContain('CC BY-NC-SA 4.0');
  expect(html).toContain('doi.org/10.6084/m9.figshare.9741788');
});

test('our own recordings are not listed', () =>
  expect(creditsHtml([mkClip([mkFrame(0, 0), mkFrame(33, 1)], 'MINE')])).not.toContain('MINE'));

test('text from a clip cannot add tags to the page', () =>
  expect(creditsHtml([dataset('A', 'https://a.org/"><script>')])).not.toContain('<script>'));

test('the saved credits page names every traced clip', () => {
  const html = readFileSync('public/credits.html', 'utf8');
  for (const id of listClips('public/signs')) {
    const { source } = JSON.parse(readFileSync(path.join('public/signs', `${id}.json`), 'utf8')) as Clip;
    if (source.kind === 'dataset') expect(html).toContain(`>${id}</a>`);
  }
}, 30_000); // It reads every clip, which is slow on a USB drive.
