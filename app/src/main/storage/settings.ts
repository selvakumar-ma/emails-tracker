import { z } from 'zod';
import type { Db } from './database';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const settingsSchema = z.strictObject({
  historyDays: z.number().int().min(0).max(30).default(7),
  alertCritical: z.boolean().default(true),
  alertHigh: z.boolean().default(true),
  quietStart: time.default('22:00'),
  quietEnd: time.default('07:00'),
  criticalBreaksQuiet: z.boolean().default(false),
  timeZone: z.string().max(64).default('Asia/Kolkata'),
  digestTime: time.default('08:00'),
  snippetLength: z.number().int().min(0).max(200).default(0),
  model: z.string().max(100).default(''),
  startAtLogin: z.boolean().default(false),
  alertsSince: z.number().int().min(0).default(0),
  lastDigestDay: z.string().max(10).default(''),
  retentionDays: z.number().int().min(1).max(365).default(90),
});

export type Settings = z.infer<typeof settingsSchema>;

/** A stored value that no longer validates falls back to its default. */
export function readSettings(db: Db): Settings {
  const rows = db.prepare('SELECT key, value_json FROM settings').all() as { key: string; value_json: string }[];
  const stored: Record<string, unknown> = {};
  for (const { key, value_json } of rows) {
    if (!Object.hasOwn(settingsSchema.shape, key)) continue;
    const field = settingsSchema.shape[key as keyof Settings];
    try {
      stored[key] = field.parse(JSON.parse(value_json));
    } catch {
      // keep the default
    }
  }
  return settingsSchema.parse(stored);
}

export function writeSettings(db: Db, changes: unknown): Settings {
  const next = settingsSchema.parse({ ...readSettings(db), ...z.record(z.string(), z.unknown()).parse(changes) });
  const save = db.prepare(
    'INSERT INTO settings (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json',
  );
  db.transaction(() => {
    for (const [key, value] of Object.entries(next)) save.run(key, JSON.stringify(value));
  })();
  return next;
}
