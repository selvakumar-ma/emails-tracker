import type { Level } from '../../../../shared/api';
import type { Db } from '../../../../core/storage/database';
import type { Logger } from '../storage/logger';
import { readSettings, writeSettings } from '../../../../core/storage/settings';
import { clock, decideAlert, inQuietHours, localDay } from '../../../../core/alerts/policy';

const MAX_AGE_MS = 86_400_000;
const GROUP_WINDOW_MS = 300_000;
const GROUP_OVER = 3;
const MAX_ATTEMPTS = 3;

export interface Notice {
  title: string;
  body: string;
  /** Message to open when clicked; undefined opens the overview. */
  itemId?: string;
}

export interface AlertDeps {
  db: Db;
  log: Logger;
  /** Resolves false when the operating system did not show the notification. */
  show: (notice: Notice) => Promise<boolean>;
  now?: () => number;
}

interface Due {
  id: number;
  gmailMessageId: string;
  sender: string;
  senderName: string | null;
  subject: string;
  snippet: string;
  level: Level;
  dedupe: string;
  attempts: number;
}

export function createAlertService(deps: AlertDeps) {
  const { db, log, show } = deps;
  const now = deps.now ?? Date.now;
  let running = false;
  let failed = false;
  const recent: number[] = [];

  /** Mail that was already there when alerts first started is never announced. */
  function since(): number {
    const settings = readSettings(db);
    if (settings.alertsSince > 0) return settings.alertsSince;
    return writeSettings(db, { alertsSince: now() }).alertsSince;
  }

  function due(time: number): Due[] {
    const settings = readSettings(db);
    const from = Math.max(since(), time - MAX_AGE_MS);
    const rows = db
      .prepare(
        `SELECT m.id, m.gmail_message_id AS gmailMessageId, m.sender, m.sender_name AS senderName, m.subject,
           m.snippet, coalesce(m.user_level, c.level) AS level,
           m.gmail_message_id || ':' || coalesce(m.snoozed_until, 0) AS dedupe,
           coalesce(al.attempts, 0) AS attempts
         FROM messages m
         JOIN classifications c ON c.id = (SELECT max(id) FROM classifications WHERE message_id = m.id)
         LEFT JOIN alerts al ON al.dedupe_key = m.gmail_message_id || ':' || coalesce(m.snoozed_until, 0)
         WHERE m.handled_at IS NULL AND coalesce(m.snoozed_until, 0) <= ?
           AND max(m.received_at, coalesce(m.snoozed_until, 0)) > ?
           AND (al.id IS NULL OR (al.status <> 'shown' AND al.attempts < ?))
         ORDER BY m.received_at`,
      )
      .all(time, from, MAX_ATTEMPTS) as Due[];
    return rows.filter((row) => decideAlert(row.level, settings, time) === 'alert');
  }

  function record(item: Due, status: 'pending' | 'shown' | 'failed', attempts: number): void {
    db.prepare(
      `INSERT INTO alerts (message_id, alert_type, dedupe_key, channel, status, attempts, created_at)
       VALUES (?, 'new', ?, 'desktop', ?, ?, ?)
       ON CONFLICT(dedupe_key) DO UPDATE SET status = excluded.status, attempts = excluded.attempts`,
    ).run(item.id, item.dedupe, status, attempts, now());
  }

  async function deliver(items: Due[], notice: Notice): Promise<void> {
    for (const item of items) record(item, 'pending', item.attempts + 1);
    const ok = await show(notice).catch(() => false);
    failed = !ok;
    for (const item of items) record(item, ok ? 'shown' : 'failed', item.attempts + 1);
    if (!ok) log('warn', 'alert_failed');
  }

  async function alerts(time: number): Promise<void> {
    const items = due(time);
    if (items.length === 0) return;
    while (recent.length > 0 && (recent[0] ?? 0) <= time - GROUP_WINDOW_MS) recent.shift();
    const grouped = recent.length + items.length > GROUP_OVER;
    recent.push(...items.map(() => time));
    if (grouped) {
      await deliver(items, { title: `${String(items.length)} emails need attention`, body: 'Open the assistant to see them.' });
      return;
    }
    const { snippetLength } = readSettings(db);
    for (const item of items) {
      const snippet = Array.from(item.snippet).slice(0, snippetLength).join('');
      await deliver([item], {
        title: `${item.level.toUpperCase()} · ${item.senderName ?? item.sender}`,
        body: [item.subject || '(no subject)', snippet].filter(Boolean).join('\n'),
        itemId: item.gmailMessageId,
      });
    }
  }

  /** Once a day, from the chosen time. A missed day is not replayed. */
  async function digest(time: number): Promise<void> {
    const settings = readSettings(db);
    const today = localDay(time, settings.timeZone);
    if (settings.lastDigestDay === today || clock(time, settings.timeZone) < settings.digestTime) return;
    if (inQuietHours(time, settings)) return;
    const counts = db
      .prepare(
        `SELECT coalesce(m.user_level, c.level) AS level, count(*) AS n FROM messages m
         JOIN classifications c ON c.id = (SELECT max(id) FROM classifications WHERE message_id = m.id)
         WHERE m.handled_at IS NULL GROUP BY 1`,
      )
      .all() as { level: Level; n: number }[];
    if (counts.length === 0) return;
    writeSettings(db, { lastDigestDay: today });
    const of = (level: Level): number => counts.find((c) => c.level === level)?.n ?? 0;
    await show({
      title: 'Daily digest',
      body: `${String(of('critical'))} critical, ${String(of('high'))} high, ${String(of('uncertain'))} to check.`,
    }).catch(() => false);
  }

  return {
    async run(): Promise<void> {
      if (running) return;
      running = true;
      try {
        const time = now();
        await alerts(time);
        await digest(time);
      } catch {
        log('error', 'alerts_crashed');
      } finally {
        running = false;
      }
    },
    /** True after the operating system refused the last notification. */
    failed: (): boolean => failed,
  };
}
