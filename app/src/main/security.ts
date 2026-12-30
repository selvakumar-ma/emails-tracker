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

/** These switches let another program read or drive the running app, so the installed app refuses them. */
export function hasDebugSwitch(args: string[], hasSwitch: (name: string) => boolean): boolean {
  // Windows Chromium takes "--", "-" or "/" before a switch name, and trims spaces around the argument.
  return (
    args.some((arg) => /^(--?|\/)(remote-debugging|inspect)/i.test(arg.trim())) ||
    ['remote-debugging-port', 'remote-debugging-pipe'].some(hasSwitch)
  );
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
