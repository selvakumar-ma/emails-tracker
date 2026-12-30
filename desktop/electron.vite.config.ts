import { defineConfig } from 'electron-vite';

// The interface is built by the frontend package (see the build:ui script).
// core/ sits outside this package, so its imports are resolved from this package's node_modules.
const resolve = { dedupe: ['zod', 'better-sqlite3-multiple-ciphers'] };

export default defineConfig({ main: { resolve }, preload: { resolve } });
