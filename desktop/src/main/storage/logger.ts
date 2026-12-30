import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface LogFields {
  messageId?: string;
  code?: string;
  count?: number;
}

export type Logger = (level: 'info' | 'warn' | 'error', event: string, fields?: LogFields) => void;

/** An allow-list, not a filter: anything that does not look like an id or a code is replaced. */
const SAFE = /^[A-Za-z0-9_.:-]{1,64}$/;
const clean = (value: string): string => (SAFE.test(value) ? value : 'redacted');

export function formatLine(level: string, event: string, fields: LogFields, now: Date): string {
  const entry: Record<string, string | number> = { time: now.toISOString(), level, event: clean(event) };
  if (fields.messageId !== undefined) entry['messageId'] = clean(fields.messageId);
  if (fields.code !== undefined) entry['code'] = clean(fields.code);
  if (typeof fields.count === 'number') entry['count'] = fields.count;
  return JSON.stringify(entry);
}

export function createLogger(directory: string, maxBytes = 1_000_000): Logger {
  const file = join(directory, 'app.log');
  return (level, event, fields = {}) => {
    try {
      mkdirSync(directory, { recursive: true });
      if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) >= maxBytes) renameSync(file, `${file}.1`);
      appendFileSync(file, `${formatLine(level, event, fields, new Date())}\n`);
    } catch {
      // Logging must never stop the app.
    }
  };
}
