import { defineConfig } from 'vitest/config';
import { saveClipRoute } from './scripts/save-clip.ts';

export default defineConfig({
  plugins: [saveClipRoute('public/signs')],
  // Saving a clip must not reload the clip maker.
  server: { watch: { ignored: ['**/public/signs/**', '**/.superpowers/**'] } },
  build: {
    rollupOptions: { input: { speak: 'index.html', clipMaker: 'clip-maker.html' } },
  },
  test: { globals: true, isolate: false, include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
});
