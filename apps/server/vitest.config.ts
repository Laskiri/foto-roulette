import { defaultServerConditions } from 'vite';
import { defineProject } from 'vitest/config';

export default defineProject({
  // Resolve workspace packages to their TypeScript sources, so tests need no prior build.
  ssr: { resolve: { conditions: ['@foto-roulette/source', ...defaultServerConditions] } },
  test: {
    name: 'server',
    include: ['src/**/*.test.ts'],
  },
});
