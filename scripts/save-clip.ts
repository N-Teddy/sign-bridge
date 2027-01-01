import { writeFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import path from 'node:path';
import type { Plugin } from 'vite';
import { validateClip } from '../src/clip/types.ts';

/** Writes a valid clip to <dir>/<id>.json. validateClip limits the id to A-Z, 0-9 and -, so it cannot be a path. */
export function saveClip(dir: string, body: unknown): string {
  const clip = validateClip(body);
  const file = path.join(dir, `${clip.id}.json`);
  writeFileSync(file, JSON.stringify(clip));
  return file;
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  // Other web sites cannot send this content type to the dev server without its permission.
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Error('Expected JSON');
  const parts: Buffer[] = [];
  for await (const part of req) parts.push(part as Buffer);
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

/** Lets the clip maker save into the project. Exists only in the dev server, never in a build. */
export function saveClipRoute(dir: string): Plugin {
  return {
    name: 'save-clip',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__save-clip', async (req, res) => {
        res.setHeader('content-type', 'application/json');
        try {
          if (req.method !== 'POST') throw new Error('Expected POST');
          res.end(JSON.stringify({ saved: saveClip(dir, await readJson(req)) }));
        } catch (error) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: (error as Error).message }));
        }
      });
    },
  };
}
