import { app, dialog } from 'electron';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { channels, type SettingsView } from '../shared/api';
import { nextMorning } from './alerts/policy';
import { createBackup, knownTimeZone, MAX_BACKUP_BYTES, preferenceSettings, restoreBackup } from './backup';
import { setStartAtLogin } from './companion';
import type { AccountService } from './gmail/account';
import type { TokenStore } from './gmail/tokens';
import { actOnItem, itemDetail, listItems } from './items/items';
import { listRules, proposals, removeRule, resetPreferences, setRule } from './items/preferences';
import { purgeExpired } from './storage/retention';
import { readSettings, writeSettings } from './storage/settings';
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
      values: preferenceSettings.strip().parse(current),
      installed: app.isPackaged,
      alertsFailed: deps.alertsFailed(),
      tomorrow: nextMorning(Date.now(), current),
    };
  });
  handle(channels.settingsSave, (input) => {
    const parsed = preferenceSettings.safeParse(input);
    if (!parsed.success || !knownTimeZone(parsed.data.timeZone)) return false;
    writeSettings(db, parsed.data);
    setStartAtLogin(parsed.data.startAtLogin);
    purgeExpired(db);
    return true;
  });

  const jsonFile = [{ name: 'Backup', extensions: ['json'] }];
  handle(channels.backupSave, async () => {
    const { filePath } = await dialog.showSaveDialog({
      title: 'Save rules and settings (includes sender addresses, not encrypted)',
      defaultPath: 'assistant-backup.json',
      filters: jsonFile,
    });
    if (!filePath) return '';
    writeFileSync(filePath, createBackup(db));
    return 'Saved.';
  });
  handle(channels.backupRestore, async () => {
    const [file] = (await dialog.showOpenDialog({ properties: ['openFile'], filters: jsonFile })).filePaths;
    if (!file) return '';
    const rules = statSync(file).size > MAX_BACKUP_BYTES ? undefined : restoreBackup(db, readFileSync(file, 'utf8'));
    if (rules === undefined) return 'That file is not a valid backup. Nothing was changed.';
    setStartAtLogin(readSettings(db).startAtLogin);
    purgeExpired(db);
    return `Restored settings and ${String(rules)} sender rules.`;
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
