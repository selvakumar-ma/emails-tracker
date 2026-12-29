import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { channels } from '../shared/api';
import { osKeyProtector } from './protector';
import { isAllowedExternalUrl, isTrustedSender, secureWebPreferences } from './security';
import { StorageError } from './storage/keys';
import { createLogger } from './storage/logger';
import { purgeExpired } from './storage/retention';
import { openStore } from './storage/store';

const devUrl = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
const pagePath = join(__dirname, '../renderer/index.html');
const appUrl = devUrl ? new URL(devUrl).href : pathToFileURL(pagePath).href;

async function createWindow(): Promise<void> {
  const window = new BrowserWindow({
    width: 1100,
    height: 750,
    minWidth: 360,
    show: false,
    webPreferences: secureWebPreferences(join(__dirname, '../preload/index.js'), app.isPackaged),
  });
  window.once('ready-to-show', () => {
    window.show();
  });
  if (devUrl) await window.loadURL(devUrl);
  else await window.loadFile(pagePath);
}

app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event) => {
    event.preventDefault();
  });
});

ipcMain.handle(channels.appVersion, (event) => {
  if (!isTrustedSender(event.senderFrame?.url ?? '', appUrl)) throw new Error('Untrusted sender');
  return app.getVersion();
});

/** Opens the encrypted store, or explains why the app cannot run. Never falls back to plain storage. */
async function startStorage(): Promise<boolean> {
  const dataDir = app.getPath('userData');
  const log = createLogger(join(dataDir, 'logs'));
  try {
    const store = await openStore(join(dataDir, 'data'), osKeyProtector, log);
    const purge = (): void => {
      try {
        purgeExpired(store.db);
      } catch {
        log('error', 'purge_failed');
      }
    };
    purge();
    const timer = setInterval(purge, 86_400_000);
    app.on('will-quit', () => {
      clearInterval(timer);
      store.close();
    });
    return true;
  } catch (error) {
    const code = error instanceof StorageError ? error.code : 'unknown';
    log('error', 'storage_failed', { code });
    dialog.showErrorBox(
      'Storage error',
      `The assistant cannot open its encrypted data (${code}). Nothing was changed. ` +
        'Sign in to the same Windows account that created the data, then start the app again.',
    );
    return false;
  }
}

async function start(): Promise<void> {
  await app.whenReady();
  if (!(await startStorage())) {
    app.exit(1);
    return;
  }
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, done) => {
    done(false);
  });
  session.defaultSession.setPermissionCheckHandler(() => false);
  if (app.isPackaged) Menu.setApplicationMenu(null);
  await createWindow();
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => {
    app.quit();
  });
  start().catch((error: unknown) => {
    console.error('Startup failed', error instanceof Error ? error.name : 'unknown');
    app.exit(1);
  });
} else {
  app.quit();
}
