import type { SyncProblem, SyncStatus } from '../../../../shared/api';
import type { Db } from '../../../../core/storage/database';
import type { Logger } from '../storage/logger';
import { SyncStopped, syncMailbox, type SyncAccount } from './engine';
import { GmailApiError, type GmailClient } from './gmailApi';

const LOW_DISK_BYTES = 1_000_000_000;
const INTERVAL_MS = 60_000;
const MAX_WAIT_MS = 900_000;

export interface SyncDeps {
  db: Db;
  log: Logger;
  /** A client for the connected account, or undefined when there is no usable token. */
  client: () => Promise<GmailClient | undefined>;
  /** Called when Google refuses the token, so that the account status can be updated. */
  onAuthFailure: () => Promise<void>;
  freeBytes: () => number;
  now?: () => number;
}

export function createSyncService(deps: SyncDeps) {
  const { db, log } = deps;
  const now = deps.now ?? Date.now;
  let running: Promise<void> | undefined;
  let problem: SyncProblem | undefined;
  let failures = 0;
  let notBefore = 0;

  const account = (): SyncAccount | undefined =>
    db.prepare("SELECT id, email FROM accounts WHERE status = 'connected'").get() as SyncAccount | undefined;

  async function once(): Promise<void> {
    const current = account();
    if (!current) return;
    try {
      const client = await deps.client();
      if (!client) {
        await deps.onAuthFailure();
        return;
      }
      const added = await syncMailbox(db, client, current, now());
      if (added > 0) log('info', 'sync_done', { count: added });
      problem = undefined;
      failures = 0;
      notBefore = 0;
    } catch (error) {
      if (error instanceof SyncStopped) return;
      const code = error instanceof GmailApiError ? error.code : 'unknown';
      log('warn', 'sync_failed', { code });
      if (code === 'auth') {
        await deps.onAuthFailure();
        return;
      }
      problem = code === 'rate_limited' || code === 'unavailable' ? code : 'failed';
      failures++;
      notBefore = now() + Math.min(INTERVAL_MS * 2 ** (failures - 1), MAX_WAIT_MS);
    }
  }

  /** Starts a sync, or joins the one already running. `force` ignores the wait after a failure. */
  function run(force = false): Promise<void> {
    if (running) return running;
    if (!force && now() < notBefore) return Promise.resolve();
    running = once()
      .catch(() => {
        log('error', 'sync_crashed');
      })
      .finally(() => {
        running = undefined;
      });
    return running;
  }

  return {
    run,
    status(): SyncStatus {
      const row = db
        .prepare(
          `SELECT s.last_sync_at AS lastSyncAt, (SELECT count(*) FROM messages m WHERE m.account_id = a.id) AS messages
           FROM accounts a LEFT JOIN sync_state s ON s.account_id = a.id`,
        )
        .get() as { lastSyncAt: number | null; messages: number } | undefined;
      return {
        running: running !== undefined,
        messages: row?.messages ?? 0,
        ...(row?.lastSyncAt == null ? {} : { lastSyncAt: row.lastSyncAt }),
        ...(problem ? { problem } : {}),
        lowDisk: deps.freeBytes() < LOW_DISK_BYTES,
      };
    },
  };
}

export type SyncService = ReturnType<typeof createSyncService>;
