import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    rollupOptions: { input: { speak: 'index.html', clipMaker: 'clip-maker.html' } },
  },
  test: { globals: true, include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
});
