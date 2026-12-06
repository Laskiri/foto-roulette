import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig } from 'vite';

/** Where `npm run dev` forwards the game server's endpoints. */
const SERVER_URL = 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': SERVER_URL, '/ws': { target: SERVER_URL, ws: true } },
  },
  // Resolve workspace packages to their TypeScript sources, so dev and tests need no prior build.
  resolve: { conditions: ['@foto-roulette/source', ...defaultClientConditions] },
});
