// The calls the web interface may make. Anything not listed here does not exist on the server.
import { z } from 'zod';
import { nextMorning } from '../../core/alerts/policy';
import { action, effect, id, sender } from '../../core/inputs';
import { actOnItem, itemDetail, listItems } from '../../core/items/items';
import { listRules, proposals, removeRule, resetPreferences, setRule } from '../../core/items/preferences';
import { knownTimeZone, preferenceSettings } from '../../core/preferenceSettings';
import type { Db } from '../../core/storage/database';
import { purgeExpired } from '../../core/storage/retention';
import { readSettings, writeSettings } from '../../core/storage/settings';
import { channels, type ClassifyStatus, type GmailStatus, type SettingsView, type SyncStatus } from '../../shared/api';
import { seedDemo } from './demo';

export const VERSION = '0.1.0';

export type Call = (...input: unknown[]) => unknown;

export function demoApi(db: Db): Map<string, Call> {
  let lastSyncAt = Date.now();
  const calls: Record<string, Call> = {
    [channels.appVersion]: () => `${VERSION} (demo)`,
    [channels.gmailStatus]: (): GmailStatus => ({ state: 'connected', email: 'demo.user@northwind.example' }),
    [channels.syncStatus]: (): SyncStatus => ({
      running: false,
      messages: listItems(db).length,
      lastSyncAt,
      lowDisk: false,
    }),
    [channels.syncNow]: () => {
      lastSyncAt = Date.now();
    },
    [channels.classifyStatus]: (): ClassifyStatus => ({ running: false, waiting: 0, models: [], exposed: false }),
    [channels.itemsList]: () => listItems(db),
    [channels.itemDetail]: (input) => {
      const found = itemDetail(db, id.parse(input));
      // There is no real message to open in Gmail.
      return found && { ...found, url: '' };
    },
    [channels.itemAct]: (input, what) => {
      actOnItem(db, id.parse(input), action.parse(what));
    },
    [channels.rulesList]: () => ({ rules: listRules(db), proposals: proposals(db) }),
    [channels.ruleSet]: (who, what) => {
      setRule(db, sender.parse(who), effect.parse(what));
    },
    [channels.ruleRemove]: (input) => {
      removeRule(db, z.number().int().parse(input));
    },
    [channels.rulesReset]: () => {
      resetPreferences(db);
    },
    [channels.settingsGet]: (): SettingsView => {
      const current = readSettings(db);
      return {
        values: preferenceSettings.strip().parse(current),
        installed: false,
        alertsFailed: false,
        tomorrow: nextMorning(Date.now(), current),
      };
    },
    [channels.settingsSave]: (input) => {
      const parsed = preferenceSettings.safeParse(input);
      if (!parsed.success || !knownTimeZone(parsed.data.timeZone)) return false;
      writeSettings(db, parsed.data);
      purgeExpired(db);
      return true;
    },
    [channels.demoReset]: () => {
      seedDemo(db);
    },
  };
  return new Map(Object.entries(calls));
}
