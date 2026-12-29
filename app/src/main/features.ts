import { app, dialog } from 'electron';
import { z } from 'zod';
import { channels, type SettingsView } from '../shared/api';
import { nextMorning } from './alerts/policy';
import { setStartAtLogin } from './companion';
import type { AccountService } from './gmail/account';
import type { TokenStore } from './gmail/tokens';
import { actOnItem, itemDetail, listItems } from './items/items';
import { listRules, proposals, removeRule, resetPreferences, setRule } from './items/preferences';
import { purgeExpired } from './storage/retention';
import { readSettings, settingsSchema, writeSettings } from './storage/settings';
import type { Store } from './storage/store';

export type Handle = (channel: string, work: (...input: unknown[]) => unknown) => void;

const id = z.string().regex(/^[\w-]{1,64}$/);
const sender = z.string().min(1).max(320);
const effect = z.enum(['at_least_high', 'at_most_low', 'always_critical']);
const action = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.enum([
      'useful',
      'wrong',
      'more_important',
      'less_important',
      'sender_important',
      'sender_low',
      'sender_critical',
      'not_a_task',
      'handled',
      'reopen',
    ]),
  }),
  z.strictObject({ type: z.literal('snooze'), until: z.number().int().positive() }),
]);
/** The only settings the interface may change. */
const preferences = settingsSchema.pick({
  alertCritical: true,
  alertHigh: true,
  quietStart: true,
  quietEnd: true,
  criticalBreaksQuiet: true,
  timeZone: true,
  digestTime: true,
  snippetLength: true,
  historyDays: true,
  retentionDays: true,
  startAtLogin: true,
});

function knownTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export interface FeatureDeps {
  handle: Handle;
  store: Store;
  account: AccountService;
  tokens: TokenStore;
  stopWork: () => void;
  alertsFailed: () => boolean;
}

export function registerFeatures(deps: FeatureDeps): void {
  const { handle, store } = deps;
  const { db } = store;

  handle(channels.itemsList, () => listItems(db));
  handle(channels.itemDetail, (input) => itemDetail(db, id.parse(input)));
  handle(channels.itemAct, (input, what) => {
    actOnItem(db, id.parse(input), action.parse(what));
  });
  handle(channels.rulesList, () => ({ rules: listRules(db), proposals: proposals(db) }));
  handle(channels.ruleSet, (who, what) => {
    setRule(db, sender.parse(who), effect.parse(what));
  });
  handle(channels.ruleRemove, (input) => {
    removeRule(db, z.number().int().parse(input));
  });
  handle(channels.rulesReset, async () => {
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      message: 'Remove all sender rules and corrections?',
      detail: 'Your accuracy labels are kept.',
      buttons: ['Cancel', 'Remove'],
      defaultId: 0,
      cancelId: 0,
    });
    if (response === 1) resetPreferences(db);
  });

  handle(channels.settingsGet, (): SettingsView => {
    const current = readSettings(db);
    return {
      values: preferences.strip().parse(current),
      installed: app.isPackaged,
      alertsFailed: deps.alertsFailed(),
      tomorrow: nextMorning(Date.now(), current),
    };
  });
  handle(channels.settingsSave, (input) => {
    const parsed = preferences.safeParse(input);
    if (!parsed.success || !knownTimeZone(parsed.data.timeZone)) return false;
    writeSettings(db, parsed.data);
    setStartAtLogin(parsed.data.startAtLogin);
    purgeExpired(db);
    return true;
  });

  handle(channels.dataDelete, async () => {
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      message: 'Delete all data?',
      detail:
        'This removes the stored mail data, rankings, rules, settings and the Gmail sign-in from this PC, then closes the app. Nothing in Gmail changes.',
      buttons: ['Cancel', 'Delete everything'],
      defaultId: 0,
      cancelId: 0,
    });
    if (response !== 1) return;
    deps.stopWork();
    const result = await deps.account.disconnect(true);
    const stillValid = result !== 'ok' || (await deps.tokens.loadPending()) !== undefined;
    setStartAtLogin(false);
    store.deleteAll();
    await dialog.showMessageBox({
      message: 'All data was deleted.',
      detail: stillValid
        ? 'Google could not be told to end the access. Remove it at myaccount.google.com/permissions.'
        : 'The app will close now.',
    });
    app.exit(0);
  });
}
