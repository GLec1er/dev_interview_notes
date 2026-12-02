import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      // тот же origin, что у API в тестах: без CORS-preflight, который msw не обрабатывает
      environmentOptions: { jsdom: { url: 'http://localhost:8888/' } },
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      testTimeout: 15_000,
      include: ['src/**/*.test.{ts,tsx}'],
      coverage: {
        provider: 'v8',
        include: ['src/services/**', 'src/lib/**'],
        reporter: ['text', 'lcov'],
        thresholds: { lines: 60, statements: 60 },
      },
    },
  }),
);
