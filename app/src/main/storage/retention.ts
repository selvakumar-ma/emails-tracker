import type { Db } from './database';
import { readSettings } from './settings';

const DAY = 86_400_000;
export const AUDIT_RETENTION_DAYS = 365;

/** Removes old mail data (and, by cascade, what was derived from it). Feedback and rules stay. */
export function purgeExpired(db: Db, now = Date.now()): { messages: number; audit: number } {
  const { retentionDays } = readSettings(db);
  return db.transaction(() => ({
    messages: db.prepare('DELETE FROM messages WHERE received_at < ?').run(now - retentionDays * DAY).changes,
    audit: db.prepare('DELETE FROM audit_events WHERE time < ?').run(now - AUDIT_RETENTION_DAYS * DAY).changes,
  }))();
}
