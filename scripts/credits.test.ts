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

test('a sign built from rules is listed as such', () => {
  const clip = dataset('NIGHT', 'https://a.org/3');
  expect(creditsHtml([{ ...clip, source: { ...clip.source, kind: 'built' } }])).toContain('NIGHT</a> (built by us');
});

test('our own recordings are not listed', () =>
  expect(creditsHtml([mkClip([mkFrame(0, 0), mkFrame(33, 1)], 'MINE')])).not.toContain('MINE'));

test('text from a clip cannot add tags to the page', () =>
  expect(creditsHtml([dataset('A', 'https://a.org/"><script>')])).not.toContain('<script>'));

test('the saved credits page names every traced clip', () => {
  const html = readFileSync('public/credits.html', 'utf8');
  for (const id of listClips('public/signs')) {
    const { source } = JSON.parse(readFileSync(path.join('public/signs', `${id}.json`), 'utf8')) as Clip;
    if (source.kind !== 'own-recording') expect(html).toContain(`>${id}</a>`);
  }
});

test('the people whose signing the camera compares with are credited', () => {
  for (const html of [creditsHtml([]), readFileSync('public/credits.html', 'utf8')]) {
    expect(html).toContain('PopSign ASL v1.0');
    expect(html).toContain('https://creativecommons.org/licenses/by/4.0/');
    expect(html).toContain('https://signdata.cc.gatech.edu');
  }
});
