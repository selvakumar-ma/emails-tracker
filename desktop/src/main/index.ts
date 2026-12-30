import { app, BrowserWindow, dialog, ipcMain, Menu, powerMonitor, protocol, session, shell } from 'electron';
import { readFileSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { channels } from '../../../shared/api';
import { createAlertService } from './alerts/service';
import { evaluate, saveLabel } from './classify/evaluation';
import { createOllama, isExposedToNetwork } from './classify/ollama';
import { createClassifyService } from './classify/service';
import { createTray, setStartAtLogin, showNotice } from './companion';
import { registerFeatures } from './features';
import { createAccountService, type AccountService } from './gmail/account';
import { loadOAuthConfig } from './gmail/config';
import { createGoogleGateway } from './gmail/google';
import { confirmAccount, confirmDisconnect } from './gmail/ipc';
import { createTokenStore } from './gmail/tokens';
import { pageFile, PAGE_SCHEME, PAGE_URL } from './page';
import { osKeyProtector } from './protector';
import { hasDebugSwitch, isAllowedExternalUrl, isTrustedSender, secureWebPreferences } from './security';
import { StorageError } from '../../../core/storage/keys';
import { createLogger, type Logger } from './storage/logger';
import { purgeExpired } from '../../../core/storage/retention';
import { readSettings } from '../../../core/storage/settings';
import { openStore, type Store } from './storage/store';
import { authorizedGet, createGmailClient, type GmailClient } from './sync/gmailApi';
import { createSyncService } from './sync/service';

const devUrl = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
const pageRoot = join(__dirname, '../renderer');
const appUrl = devUrl ? new URL(devUrl).href : PAGE_URL;

// Must be declared before the app is ready.
protocol.registerSchemesAsPrivileged([{ scheme: PAGE_SCHEME, privileges: { standard: true, secure: true } }]);

function servePage(): void {
  protocol.handle(PAGE_SCHEME, (request) => {
    const file = pageFile(pageRoot, request.url);
    if (!file) return new Response(null, { status: 404 });
    try {
      return new Response(readFileSync(file.path), {
        headers: { 'Content-Type': file.type, 'X-Content-Type-Options': 'nosniff' },
      });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

let mainWindow: BrowserWindow | undefined;
let tray: Electron.Tray | undefined;
let quitting = false;

async function createWindow(visible: boolean): Promise<BrowserWindow> {
  const window = new BrowserWindow({
    width: 1100,
    height: 750,
    minWidth: 360,
    show: false,
    webPreferences: secureWebPreferences(join(__dirname, '../preload/index.js'), app.isPackaged),
  });
  mainWindow = window;
  if (visible) {
    window.once('ready-to-show', () => {
      window.show();
    });
  }
  // Closing only hides the window, so that checks and alerts carry on from the tray.
  window.on('close', (event) => {
    if (quitting || !tray) return;
    event.preventDefault();
    window.hide();
  });
  await window.loadURL(appUrl);
  return window;
}

/** Brings the window forward, optionally on one message. */
async function openWindow(itemId?: string): Promise<void> {
  const window = mainWindow && !mainWindow.isDestroyed() ? mainWindow : await createWindow(false);
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
  if (itemId) window.webContents.send(channels.itemShow, itemId);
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

/** Every handler answers only the app's own page, and must validate any input it takes. */
function handle(channel: string, work: (...input: unknown[]) => unknown): void {
  ipcMain.handle(channel, (event, ...input: unknown[]) => {
    if (!isTrustedSender(event.senderFrame?.url ?? '', appUrl)) throw new Error('Untrusted sender');
    return work(...input);
  });
}

function startGmail(store: Store, log: Logger): void {
  // The interface asks for the version once it is running, so the log shows whether it loaded.
  handle(channels.appVersion, () => {
    log('info', 'interface_ready');
    return app.getVersion();
  });
  const config = loadOAuthConfig([
    join(app.getPath('userData'), 'oauth.env'),
    ...(app.isPackaged ? [] : [join(app.getAppPath(), '.env')]),
  ]);
  const dataDir = join(app.getPath('userData'), 'data');
  const tokens = createTokenStore(dataDir, osKeyProtector);
  const service: AccountService = createAccountService({
    db: store.db,
    tokens,
    log,
    // The sign-in address is built by the Google library, never taken from the interface or an email.
    google: config && createGoogleGateway(config, (url) => shell.openExternal(url)),
    confirmAccount,
  });
  // Kept between runs so that the short-lived access token is reused.
  let cached: { token: string; client: GmailClient } | undefined;
  const gmailClient = async (): Promise<GmailClient | undefined> => {
    const token = await tokens.load();
    if (!config || !token) return undefined;
    if (cached?.token !== token) cached = { token, client: createGmailClient(authorizedGet(config, token)) };
    return cached.client;
  };
  const sync = createSyncService({
    db: store.db,
    log,
    client: gmailClient,
    onAuthFailure: () => service.check(),
    freeBytes: () => {
      const disk = statfsSync(dataDir);
      return disk.bavail * disk.bsize;
    },
  });
  handle(channels.gmailStatus, () => service.status());
  handle(channels.gmailConnect, async () => {
    const result = await service.connect();
    if (result === 'ok') void sync.run(true);
    return result;
  });
  handle(channels.syncStatus, () => sync.status());
  handle(channels.syncNow, () => sync.run(true));

  const classifier = createClassifyService({
    db: store.db,
    log,
    provider: createOllama(),
    client: gmailClient,
    isExposed: isExposedToNetwork,
  });
  handle(channels.classifyStatus, () => classifier.status());
  handle(channels.classifyModel, (name) => {
    classifier.setModel(z.string().max(100).parse(name));
    void classifier.run();
  });
  handle(channels.labelNext, () => classifier.labelCandidate());
  handle(channels.labelSave, (messageId, level) => {
    saveLabel(
      store.db,
      z.string().regex(/^[\w-]{1,64}$/).parse(messageId),
      z.enum(['critical', 'high', 'normal', 'low']).parse(level),
    );
  });
  handle(channels.labelResults, () => evaluate(store.db));
  void classifier.run();
  const classifyTimer = setInterval(() => void classifier.run(), 60_000);
  app.on('will-quit', () => {
    classifier.stop();
    clearInterval(classifyTimer);
  });

  const alerts = createAlertService({
    db: store.db,
    log,
    show: (notice) => showNotice(notice, (itemId) => void openWindow(itemId)),
  });
  void alerts.run();
  const alertTimer = setInterval(() => void alerts.run(), 15_000);
  app.on('will-quit', () => {
    clearInterval(alertTimer);
  });
  registerFeatures({
    handle,
    store,
    account: service,
    tokens,
    stopWork: () => {
      classifier.stop();
      clearInterval(alertTimer);
    },
    alertsFailed: alerts.failed,
  });
  setStartAtLogin(readSettings(store.db).startAtLogin);
  handle(channels.gmailDisconnect, () => confirmDisconnect(service));
  const check = (): void => {
    service.check().catch(() => {
      log('error', 'check_failed');
    });
  };
  check();
  const timer = setInterval(check, 3_600_000);
  void sync.run();
  const syncTimer = setInterval(() => void sync.run(), 60_000);
  powerMonitor.on('resume', () => void sync.run(true));
  app.on('will-quit', () => {
    clearInterval(timer);
    clearInterval(syncTimer);
  });
}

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
    startGmail(store, log);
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
  servePage();
  if (!(await startStorage())) {
    app.exit(1);
    return;
  }
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, done) => {
    done(false);
  });
  session.defaultSession.setPermissionCheckHandler(() => false);
  if (app.isPackaged) Menu.setApplicationMenu(null);
  tray = createTray(() => void openWindow());
  // Started at login, the app stays in the tray.
  await createWindow(!process.argv.includes('--hidden'));
}

// Windows needs this to show notifications under the app's name.
// A development run has no Start menu entry, so it must use the program path instead.
app.setAppUserModelId(app.isPackaged ? 'local.gmail-office-assistant' : process.execPath);

if (app.isPackaged && hasDebugSwitch(process.argv, (name) => app.commandLine.hasSwitch(name))) {
  app.exit(1);
} else if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    void openWindow();
  });
  app.on('before-quit', () => {
    quitting = true;
  });
  app.on('window-all-closed', () => {
    app.quit();
  });
  start().catch((error: unknown) => {
    console.error('Startup failed', error instanceof Error ? error.name : 'unknown');
    app.exit(1);
  });
} else {
  // Leave at once: a second copy that starts up further complains that it cannot use the cache.
  app.exit(0);
}
