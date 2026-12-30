import { recordAudit } from '../../../../core/storage/audit';
import type { Db } from '../../../../core/storage/database';
import { readSettings } from '../../../../core/storage/settings';
import { GmailApiError, type GmailClient, type HistoryPage } from './gmailApi';
import { isReceivedMail, parseMessage } from './parse';

const DAY = 86_400_000;

export interface SyncAccount {
  id: number;
  email: string;
}

/** Thrown when the account was disconnected or replaced while a sync was running. */
export class SyncStopped extends Error {}

/**
 * Brings the local store up to date. The checkpoint moves only after every change is stored, so an
 * interrupted run is repeated, and repeating it is harmless because messages are keyed by Gmail id.
 */
export async function syncMailbox(db: Db, client: GmailClient, account: SyncAccount, now = Date.now()): Promise<number> {
  const settings = readSettings(db);

  // Re-checked before every write, because requests take time.
  const assertActive = (): void => {
    const active = db
      .prepare("SELECT 1 FROM accounts WHERE id = ? AND email = ? AND status = 'connected'")
      .get(account.id, account.email);
    if (!active) throw new SyncStopped();
  };

  const labelsOf = (messageId: string): string[] | undefined => {
    const row = db.prepare('SELECT label_ids_json FROM messages WHERE gmail_message_id = ?').get(messageId) as
      | { label_ids_json: string }
      | undefined;
    return row ? (JSON.parse(row.label_ids_json) as string[]) : undefined;
  };

  let added = 0;
  async function store(messageId: string): Promise<void> {
    if (labelsOf(messageId)) return;
    let record;
    try {
      record = parseMessage(await client.metadata(messageId), settings.snippetLength);
    } catch (error) {
      if (error instanceof GmailApiError && error.code === 'not_found') return; // deleted meanwhile
      throw error;
    }
    if (!isReceivedMail(record.labelIds) || record.receivedAt < now - settings.retentionDays * DAY) return;
    assertActive();
    added += db
      .prepare(
        `INSERT INTO messages (account_id, gmail_message_id, thread_id, sender, sender_name, subject, snippet,
           received_at, label_ids_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(gmail_message_id) DO NOTHING`,
      )
      .run(
        account.id,
        record.gmailMessageId,
        record.threadId,
        record.sender,
        record.senderName,
        record.subject,
        record.snippet,
        record.receivedAt,
        JSON.stringify(record.labelIds),
      ).changes;
  }

  const saveCheckpoint = (historyId: string): void => {
    assertActive();
    db.prepare(
      `INSERT INTO sync_state (account_id, history_id, last_sync_at) VALUES (?, ?, ?)
       ON CONFLICT(account_id) DO UPDATE SET history_id = excluded.history_id, last_sync_at = excluded.last_sync_at`,
    ).run(account.id, historyId, now);
  };

  async function fullSync(lastSyncAt: number | undefined): Promise<void> {
    // Taken before listing, so that mail arriving during the scan is picked up next time.
    const historyId = await client.currentHistoryId();
    // After a long absence, reach back to the last successful sync, within the retention period.
    const window = now - settings.historyDays * DAY;
    const after = Math.max(Math.min(window, lastSyncAt ?? window), now - settings.retentionDays * DAY);
    if (after < now) {
      let pageToken: string | undefined;
      do {
        assertActive();
        const page = await client.listMessageIds(after, pageToken);
        for (const messageId of page.ids) await store(messageId);
        pageToken = page.nextPageToken;
      } while (pageToken);
    }
    saveCheckpoint(historyId);
  }

  async function apply(page: HistoryPage): Promise<void> {
    for (const record of page.history) {
      for (const { message } of record.messagesAdded) await store(message.id);
      const changes = [
        ...record.labelsAdded.map((c) => ({ ...c, add: true })),
        ...record.labelsRemoved.map((c) => ({ ...c, add: false })),
      ];
      for (const { message, labelIds, add } of changes) {
        const current = labelsOf(message.id);
        if (current) {
          const next = new Set(current);
          for (const label of labelIds) {
            if (add) next.add(label);
            else next.delete(label);
          }
          assertActive();
          db.prepare('UPDATE messages SET label_ids_json = ? WHERE gmail_message_id = ?').run(
            JSON.stringify([...next]),
            message.id,
          );
        } else if (!add && labelIds.some((label) => label === 'SPAM' || label === 'TRASH')) {
          await store(message.id); // rescued from spam or trash
        }
      }
      for (const { message } of record.messagesDeleted) {
        assertActive();
        db.prepare('DELETE FROM messages WHERE gmail_message_id = ?').run(message.id);
      }
    }
  }

  async function incremental(startHistoryId: string): Promise<void> {
    let pageToken: string | undefined;
    let latest: string;
    do {
      assertActive();
      const page = await client.history(startHistoryId, pageToken);
      await apply(page);
      latest = page.historyId;
      pageToken = page.nextPageToken;
    } while (pageToken);
    saveCheckpoint(latest);
  }

  const state = db.prepare('SELECT history_id, last_sync_at FROM sync_state WHERE account_id = ?').get(account.id) as
    | { history_id: string | null; last_sync_at: number | null }
    | undefined;
  if (!state?.history_id) {
    await fullSync(state?.last_sync_at ?? undefined);
    return added;
  }
  try {
    await incremental(state.history_id);
  } catch (error) {
    if (!(error instanceof GmailApiError && error.code === 'not_found')) throw error;
    recordAudit(db, { actor: 'system', eventType: 'sync_history_expired' }, now);
    await fullSync(state.last_sync_at ?? undefined);
  }
  return added;
}
