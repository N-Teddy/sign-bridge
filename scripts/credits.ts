// Run "pnpm credits" after adding clips traced from a dataset: it rewrites public/credits.html.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Clip } from '../src/clip/types.ts';
import { listClips } from './save-clip.ts';

/** How each dataset asks to be cited. */
const CITATIONS: Record<string, string> = {
  'ASL Signbank': 'Hochgesang, J. A., Crasborn, O., &amp; Lillo-Martin, D. (2017-2026). <i>ASL Signbank</i>. <a href="https://aslsignbank.com">https://aslsignbank.com</a>. <a href="https://doi.org/10.6084/m9.figshare.9741788">https://doi.org/10.6084/m9.figshare.9741788</a>',
};
const LICENCES: Record<string, string> = {
  'CC BY-NC-SA 4.0': 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
};

/** public/recognise/people.json is made from these videos by scripts/learn-signs.ts. */
const CAMERA_EXAMPLES = `<h2>PopSign ASL v1.0</h2>
<p>To recognise signs, the camera compares them with the clips above and with the signing of volunteers in this dataset. A computer traced their hands; only those numbers, not the videos, are part of this app.</p>
<p>Pour reconnaître les signes, la caméra les compare aussi à ceux des volontaires de ces vidéos.</p>
<p>Starner, T., et al. (2023). <i>PopSign ASL v1.0: An Isolated American Sign Language Dataset Collected via Smartphones</i>. Georgia Institute of Technology. <a href="https://signdata.cc.gatech.edu">https://signdata.cc.gatech.edu</a></p>
<p>Licence: <a href="${LICENCES['CC BY 4.0']}">CC BY 4.0</a>.</p>`;

const escape = (s: string) =>
  s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function creditsHtml(clips: Clip[]): string {
  const traced = clips.filter(c => c.source.kind !== 'own-recording');
  const sections = [...new Set(traced.map(c => c.source.dataset!))].map(name => {
    const mine = traced.filter(c => c.source.dataset === name);
    const licence = mine[0].source.licence!;
    const licenceName = LICENCES[licence] ? `<a href="${LICENCES[licence]}">${escape(licence)}</a>` : escape(licence);
    return `<h2>${escape(name)}</h2>
<p>${CITATIONS[name] ?? ''}</p>
<p>Licence: ${licenceName}. Our traced clips are shared under the same licence.</p>
<ul>
${mine.map(c => `<li><a href="${escape(c.source.link!)}">${escape(c.id)}</a>${c.source.kind === 'built' ? ' (built by us from rules; only the handshape comes from this video)' : ''}</li>`).join('\n')}
</ul>`;
  });
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Where the signs come from</title>
<style>
body { margin: 0 auto; max-width: 720px; padding: 16px; font: 17px/1.5 system-ui, sans-serif; color: #12262b; }
ul { padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 4px 16px; }
a { color: #0f5c63; }
</style>
<h1>Where the signs come from</h1>
<p>A computer traced the movement of the signers in the videos below, cut it to the sign and moved it onto the avatar. Some clips were mirrored. The videos themselves are not part of this app. The makers of the videos have not checked or approved the result, and mistakes in it are ours.</p>
<p>Un ordinateur a suivi le mouvement des personnes qui signent dans les vidéos ci-dessous, puis l'a appliqué à l'avatar. Les auteurs des vidéos n'ont ni vérifié ni approuvé le résultat.</p>
${sections.join('\n')}
${CAMERA_EXAMPLES}
</html>
`;
}

if (process.argv[1]?.endsWith('credits.ts')) {
  const dir = 'public/signs';
  const clips = listClips(dir).map(id => JSON.parse(readFileSync(path.join(dir, `${id}.json`), 'utf8')) as Clip);
  writeFileSync('public/credits.html', creditsHtml(clips));
  console.log(`Credits written for ${clips.filter(c => c.source.kind !== 'own-recording').length} signs`);
}
