import { validateClip, type Clip } from '../clip/types';
import type { Lexicon } from './text-to-signs';

export interface SignLibrary {
  lexicon: Lexicon;
  has(id: string): boolean;
  /** Null, with a console warning, when the clip is missing or broken. */
  getClip(id: string): Promise<Clip | null>;
}

export async function loadLibrary(baseUrl = '/signs', fetcher: typeof fetch = fetch): Promise<SignLibrary> {
  const getJson = async (name: string): Promise<unknown> => {
    const res = await fetcher(`${baseUrl}/${name}`);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    return res.json();
  };
  const [lexicon, index] = await Promise.all([getJson('lexicon.json'), getJson('index.json')]);
  const ids = new Set(index as string[]);
  const clips = new Map<string, Promise<Clip | null>>();
  const warned = new Set<string>();

  const load = async (id: string): Promise<Clip | null> => {
    try {
      const clip = validateClip(await getJson(`${id}.json`));
      if (clip.id !== id) throw new Error(`the file holds ${clip.id}`);
      return clip;
    } catch (error) {
      clips.delete(id);
      if (!warned.has(id)) console.warn(`Skipping the sign ${id}:`, (error as Error).message);
      warned.add(id);
      return null;
    }
  };

  return {
    lexicon: lexicon as Lexicon,
    has: id => ids.has(id),
    getClip(id) {
      let clip = clips.get(id);
      if (!clip) clips.set(id, clip = load(id));
      return clip;
    },
  };
}
