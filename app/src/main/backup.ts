import { z } from 'zod';
import { listRules, setRule } from './items/preferences';
import type { Db } from './storage/database';
import { readSettings, settingsSchema, writeSettings } from './storage/settings';

export const MAX_BACKUP_BYTES = 1_000_000;

/** Rules and settings only. Mail data can be synced again from Gmail, and no key or token is ever exported. */
export const preferenceSettings = settingsSchema.pick({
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

export function knownTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone });
    return true;
  } catch {
    return false;
  }
}

const backup = z.strictObject({
  version: z.literal(1),
  settings: preferenceSettings,
  rules: z
    .array(
      z.strictObject({
        sender: z.string().min(1).max(320),
        effect: z.enum(['at_least_high', 'at_most_low', 'always_critical']),
      }),
    )
    .max(5000),
});

export function createBackup(db: Db): string {
  const content: z.infer<typeof backup> = {
    version: 1,
    settings: preferenceSettings.strip().parse(readSettings(db)),
    rules: listRules(db).map(({ sender, effect }) => ({ sender, effect })),
  };
  return JSON.stringify(content, null, 2);
}

/** A file is untrusted input: it is applied only if all of it is valid. Returns the number of rules. */
export function restoreBackup(db: Db, text: string): number | undefined {
  if (text.length > MAX_BACKUP_BYTES) return undefined;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return undefined;
  }
  const parsed = backup.safeParse(data);
  if (!parsed.success || !knownTimeZone(parsed.data.settings.timeZone)) return undefined;
  db.transaction(() => {
    writeSettings(db, parsed.data.settings);
    for (const rule of parsed.data.rules) setRule(db, rule.sender, rule.effect);
  })();
  return parsed.data.rules.length;
}
