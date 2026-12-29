import type { WebPreferences } from 'electron';

export function secureWebPreferences(preload: string, isPackaged: boolean): WebPreferences {
  return {
    preload,
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    webSecurity: true,
    webviewTag: false,
    devTools: !isPackaged,
  };
}

/** Only Gmail over HTTPS may be handed to the system browser. */
export function isAllowedExternalUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.host === 'mail.google.com' && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Windows drive letters are case-insensitive; Chromium upper-cases them, Node may not. */
function normalizedPath(url: URL): string {
  return url.pathname.replace(/^\/[a-z]:/, (drive) => drive.toUpperCase());
}

/** IPC is accepted only from the app's own page. */
export function isTrustedSender(frameUrl: string, appUrl: string): boolean {
  try {
    const frame = new URL(frameUrl);
    const app = new URL(appUrl);
    return frame.protocol === app.protocol && frame.host === app.host && normalizedPath(frame) === normalizedPath(app);
  } catch {
    return false;
  }
}
