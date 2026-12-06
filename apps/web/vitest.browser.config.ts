import { playwright } from '@vitest/browser-playwright';
import { defineProject, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

// Real-browser tests via Playwright, run in Chromium, Firefox and WebKit. Kept apart from the jsdom
// project in vitest.config.ts.
export default mergeConfig(
  viteConfig,
  defineProject({
    test: {
      name: 'web-browser',
      include: ['src/**/*.browser.test.ts'],
      browser: {
        enabled: true,
        headless: true,
        provider: playwright(),
        instances: [{ browser: 'chromium' }, { browser: 'firefox' }, { browser: 'webkit' }],
      },
    },
  }),
);
