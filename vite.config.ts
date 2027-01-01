import { defineConfig } from 'vitest/config';
import { signsRoutes } from './scripts/save-clip.ts';

export default defineConfig({
  // Two separate pages: a wrong address is a 404, not the speak screen.
  appType: 'mpa',
  plugins: [signsRoutes('public/signs')],
  // Saving a clip must not reload the clip maker.
  server: { watch: { ignored: ['**/public/signs/**', '**/.superpowers/**'] } },
  build: {
    rollupOptions: { input: { speak: 'index.html', clipMaker: 'clip-maker.html' } },
  },
  // The project can live on a slow USB drive, where reading many files takes a while.
  test: { globals: true, testTimeout: 30_000, isolate: false, include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
});
