// Starts the frontend's dev server, then the desktop app pointed at it.
import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = realpathSync.native(fileURLToPath(new URL('..', import.meta.url)));
const frontend = join(root, '..', 'frontend');
const url = 'http://localhost:5173';
const run = (cwd, script, args, env) =>
  spawn(process.execPath, [join(cwd, 'node_modules', ...script), ...args], { cwd, stdio: 'inherit', env });

const server = run(frontend, ['vite', 'bin', 'vite.js'], [], process.env);
const answers = () => fetch(url).then((response) => response.ok, () => false);
for (let tries = 0; !(await answers()); tries++) {
  if (server.exitCode !== null || tries > 100) {
    server.kill();
    process.exit(1);
  }
  await wait(200);
}
const desktop = run(root, ['electron-vite', 'bin', 'electron-vite.js'], ['dev', ...process.argv.slice(2)], {
  ...process.env,
  ELECTRON_RENDERER_URL: url,
});
desktop.on('exit', (status) => {
  server.kill();
  process.exit(status ?? 1);
});
