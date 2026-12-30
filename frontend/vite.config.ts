import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { contentSecurityPolicy } from './csp.ts';

function csp(isDev: boolean, apiOrigin?: string): Plugin {
  return {
    name: 'inject-csp',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy(isDev, apiOrigin) },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig(({ command, mode }) => {
  const apiUrl = loadEnv(mode, import.meta.dirname, 'VITE_')['VITE_API_URL'];
  // A hosted build without a server address would be a page that cannot work.
  if (process.env['VERCEL'] && !apiUrl) throw new Error('Set VITE_API_URL in the Vercel project.');
  // The client appends paths to this, so it must be an address alone.
  if (apiUrl && new URL(apiUrl).origin !== apiUrl) throw new Error('VITE_API_URL must have no path or slash.');
  return {
    root: 'src',
    base: './',
    envDir: '..',
    plugins: [react(), csp(command === 'serve', apiUrl)],
    // The desktop app loads this address in development, so it must not move to another port.
    server: { port: 5173, strictPort: true },
    build: { outDir: '../dist', emptyOutDir: true },
  };
});
