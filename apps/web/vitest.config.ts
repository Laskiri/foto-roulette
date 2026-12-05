import { configDefaults, defineProject, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineProject({
    test: {
      name: 'web',
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}'],
      // Real-browser tests run in their own project (vitest.browser.config.ts).
      exclude: [...configDefaults.exclude, '**/*.browser.test.ts'],
      setupFiles: ['src/test-setup.ts'],
    },
  }),
);
