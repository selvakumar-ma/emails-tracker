import { defineConfig } from 'vite';

// core/ and shared/ sit outside this package, so their imports are resolved from this package's node_modules.
export default defineConfig({
  resolve: { dedupe: ['zod', 'better-sqlite3-multiple-ciphers'] },
  build: { ssr: 'src/server.ts', outDir: 'dist', emptyOutDir: true, target: 'node24' },
});
