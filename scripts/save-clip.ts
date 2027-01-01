import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import path from 'node:path';
import type { Plugin } from 'vite';
import { validateClip } from '../src/clip/types.ts';

export class ClipExistsError extends Error {}

/** Writes a valid clip to <dir>/<id>.json. validateClip limits the id to A-Z, 0-9 and -, so it cannot be a path. */
export function saveClip(dir: string, body: unknown, replace = false): string {
  const clip = validateClip(body);
  const file = path.join(dir, `${clip.id}.json`);
  if (!replace && existsSync(file)) throw new ClipExistsError(`There is already a clip for ${clip.id}`);
  writeFileSync(file, JSON.stringify(clip));
  return file;
}

/** The ids of every clip in the folder. */
export const listClips = (dir: string): string[] =>
  readdirSync(dir).filter(f => /^[A-Z0-9-]+\.json$/.test(f)).map(f => f.replace(/\.json$/, '')).sort();

/** What the browser gets for /signs/<name>: index.json is always up to date. Null when there is no such file. */
export function readSign(dir: string, name: string): string | null {
  if (name === 'index.json') return JSON.stringify(listClips(dir));
  const file = path.join(dir, name);
  return /^[A-Za-z0-9-]+\.json$/.test(name) && existsSync(file) ? readFileSync(file, 'utf8') : null;
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  // Other web sites cannot send this content type to the dev server without its permission.
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Error('Expected JSON');
  const parts: Buffer[] = [];
  for await (const part of req) parts.push(part as Buffer);
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

/**
 * Lets the clip maker save into the project, and the app use a clip at once: Vite itself only knows the files
 * that were in public/ when it started. Exists only in the dev server, never in a build.
 */
export function signsRoutes(dir: string): Plugin {
  return {
    name: 'signs-routes',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/signs', (req, res) => {
        const found = readSign(dir, (req.url ?? '').split('?')[0].slice(1));
        res.statusCode = found === null ? 404 : 200;
        res.setHeader('content-type', 'application/json');
        res.setHeader('cache-control', 'no-store');
        res.end(found ?? 'null');
      });
      server.middlewares.use('/__save-clip', async (req, res) => {
        res.setHeader('content-type', 'application/json');
        try {
          if (req.method !== 'POST') throw new Error('Expected POST');
          res.end(JSON.stringify({ saved: saveClip(dir, await readJson(req), req.url?.endsWith('?replace=1')) }));
        } catch (error) {
          res.statusCode = error instanceof ClipExistsError ? 409 : 400;
          res.end(JSON.stringify({ error: (error as Error).message }));
        }
      });
    },
  };
}
