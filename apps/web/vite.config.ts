import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Resolve workspace packages to their TypeScript sources, so dev and tests need no prior build.
  resolve: { conditions: ['@foto-roulette/source', ...defaultClientConditions] },
});
