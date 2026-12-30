// The web version of the desktop bridge: the same calls, sent to the demo backend over HTTPS.
import { channels, type ActionResult, type AssistantApi } from '../../../shared/api';

const TOKEN = 'assistant-session';

export const signedIn = (): boolean => sessionStorage.getItem(TOKEN) !== null;

export function signOut(): void {
  sessionStorage.removeItem(TOKEN);
  location.reload();
}

const post = (url: string, body: unknown, token?: string): Promise<Response> =>
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });

/** Returns a message for the user, or nothing on success. */
export async function signIn(server: string, password: string): Promise<string> {
  try {
    const response = await post(`${server}/login`, { password });
    if (response.status === 401) return 'That password is not right.';
    if (response.status === 429) return 'Too many attempts. Wait a minute and try again.';
    if (!response.ok) return 'The server could not sign you in.';
    sessionStorage.setItem(TOKEN, ((await response.json()) as { token: string }).token);
    return '';
  } catch {
    return 'The server cannot be reached. It may still be starting; try again in a minute.';
  }
}

export function createHttpApi(server: string): AssistantApi {
  const call = async <T>(channel: string, ...args: unknown[]): Promise<T> => {
    const response = await post(`${server}/rpc/${channel}`, { args }, sessionStorage.getItem(TOKEN) ?? '');
    // The session has ended, so go back to the sign-in screen.
    if (response.status === 401) signOut();
    if (!response.ok) throw new Error('Request failed');
    return ((await response.json()) as { result: T }).result;
  };
  // These need the desktop app. The web screens do not offer them.
  const desktopOnly = (): Promise<ActionResult> => Promise.resolve('not_configured');
  const unavailable = (): Promise<string> => Promise.resolve('Only in the desktop app.');
  const nothing = (): Promise<void> => Promise.resolve();

  return {
    appVersion: () => call(channels.appVersion),
    gmailStatus: () => call(channels.gmailStatus),
    gmailConnect: desktopOnly,
    gmailDisconnect: desktopOnly,
    syncStatus: () => call(channels.syncStatus),
    syncNow: () => call(channels.syncNow),
    classifyStatus: () => call(channels.classifyStatus),
    classifyModel: nothing,
    itemsList: () => call(channels.itemsList),
    itemDetail: (id) => call(channels.itemDetail, id),
    itemAct: (id, action) => call(channels.itemAct, id, action),
    onShowItem: () => () => undefined,
    rulesList: () => call(channels.rulesList),
    ruleSet: (sender, effect) => call(channels.ruleSet, sender, effect),
    ruleRemove: (id) => call(channels.ruleRemove, id),
    rulesReset: async () => {
      if (window.confirm('Remove all sender rules and corrections?')) await call(channels.rulesReset);
    },
    settingsGet: () => call(channels.settingsGet),
    settingsSave: (values) => call(channels.settingsSave, values),
    dataDelete: nothing,
    backupSave: unavailable,
    backupRestore: unavailable,
    labelNext: () => Promise.resolve({ labelled: 0 }),
    labelSave: nothing,
    labelResults: () => Promise.resolve([]),
  };
}

export async function resetDemo(server: string): Promise<void> {
  const response = await post(`${server}/rpc/${channels.demoReset}`, { args: [] }, sessionStorage.getItem(TOKEN) ?? '');
  if (response.status === 401) signOut();
  else location.reload();
}
