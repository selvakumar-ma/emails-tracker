import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { dedupe: ['zod', 'better-sqlite3-multiple-ciphers'] },
  test: { include: ['tests/**/*.test.ts'] },
});
