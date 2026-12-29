import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KeyProtector } from '../../src/main/storage/keys';
import { writeSettings } from '../../src/main/storage/settings';
import { openStore, type Store } from '../../src/main/storage/store';
import { SyncStopped, syncMailbox } from '../../src/main/sync/engine';
import {
  createGmailClient,
  GmailApiError,
  toApiError,
  type GmailClient,
  type HistoryPage,
  type MessageMetadata,
} from '../../src/main/sync/gmailApi';
import { decodeHeader, parseMessage } from '../../src/main/sync/parse';
import { createSyncService } from '../../src/main/sync/service';

const protector: KeyProtector = {
  isAvailable: () => Promise.resolve(true),
  encrypt: (plain) => Promise.resolve(Buffer.from(plain)),
  decrypt: (data) => Promise.resolve(data.toString()),
};
const NOW = Date.UTC(2026, 11, 29);
const account = { id: 1, email: 'me@gmail.com' };

let dir: string;
let store: Store;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-sync-'));
  store = await openStore(join(dir, 'data'), protector, () => undefined);
  store.db
    .prepare("INSERT INTO accounts (email, scopes, status, created_at) VALUES (?, '', 'connected', ?)")
    .run(account.email, NOW);
});
afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

const mail = (id: string, labelIds = ['INBOX']): MessageMetadata => ({
  id,
  threadId: id,
  labelIds,
  snippet: 'Hello &amp; welcome',
  internalDate: String(NOW - 1000),
  payload: {
    headers: [
      { name: 'From', value: '"Asha Rao" <Asha@Example.com>' },
      { name: 'Subject', value: `Subject ${id}` },
    ],
  },
});

const page = (historyId: string, record: Partial<HistoryPage['history'][number]> = {}): HistoryPage => ({
  historyId,
  history: [{ messagesAdded: [], messagesDeleted: [], labelsAdded: [], labelsRemoved: [], ...record }],
});

function mailbox(messages: MessageMetadata[]) {
  const byId = new Map(messages.map((m) => [m.id, m]));
  return {
    currentHistoryId: vi.fn<GmailClient['currentHistoryId']>().mockResolvedValue('100'),
    listMessageIds: vi.fn<GmailClient['listMessageIds']>(() => Promise.resolve({ ids: [...byId.keys()] })),
    history: vi.fn<GmailClient['history']>().mockResolvedValue(page('100')),
    metadata: vi.fn<GmailClient['metadata']>((id) => {
      const found = byId.get(id);
      return found ? Promise.resolve(found) : Promise.reject(new GmailApiError('not_found'));
    }),
    fullMessage: vi.fn<GmailClient['fullMessage']>(),
    hasSentTo: vi.fn<GmailClient['hasSentTo']>(),
    add: (m: MessageMetadata) => byId.set(m.id, m),
  };
}

const rows = () =>
  store.db.prepare('SELECT gmail_message_id AS id, label_ids_json AS labels FROM messages ORDER BY id').all() as {
    id: string;
    labels: string;
  }[];
const checkpoint = () =>
  (store.db.prepare('SELECT history_id FROM sync_state').get() as { history_id: string } | undefined)?.history_id;
const sync = (client: GmailClient) => syncMailbox(store.db, client, account, NOW);

describe('first scan', () => {
  it('stores received mail of the last 7 days and saves the checkpoint', async () => {
    const client = mailbox([mail('a'), mail('sent', ['SENT']), mail('junk', ['SPAM']), mail('self', ['SENT', 'INBOX'])]);
    expect(await sync(client)).toBe(2);
    expect(rows().map((r) => r.id)).toEqual(['a', 'self']);
    expect(client.listMessageIds).toHaveBeenCalledWith(NOW - 7 * 86_400_000, undefined);
    expect(checkpoint()).toBe('100');
  });

  it('continues after an interruption without duplicates', async () => {
    const client = mailbox([mail('a'), mail('b'), mail('c')]);
    const working: GmailClient['metadata'] = (id) => Promise.resolve(mail(id));
    client.metadata.mockImplementation((id) =>
      id === 'b' ? Promise.reject(new GmailApiError('unavailable')) : working(id),
    );
    await expect(sync(client)).rejects.toThrow('unavailable');
    expect(rows()).toHaveLength(1);
    expect(checkpoint()).toBeUndefined();

    client.metadata.mockImplementation(working);
    client.metadata.mockClear();
    expect(await sync(client)).toBe(2);
    expect(rows().map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(client.metadata).not.toHaveBeenCalledWith('a');
  });

  it('stops when the account is disconnected during the scan', async () => {
    const client = mailbox([mail('a')]);
    client.metadata.mockImplementation((id) => {
      store.db.prepare("UPDATE accounts SET status = 'disconnected'").run();
      return Promise.resolve(mail(id));
    });
    await expect(sync(client)).rejects.toThrow(SyncStopped);
    expect(rows()).toHaveLength(0);
  });
});

describe('later checks', () => {
  it('applies new mail, label changes and deletions, and can repeat them', async () => {
    const client = mailbox([mail('a'), mail('b')]);
    await sync(client);
    client.add(mail('c'));
    client.add(mail('rescued'));
    client.history.mockResolvedValue(
      page('200', {
        messagesAdded: [{ message: { id: 'c' } }, { message: { id: 'gone' } }],
        labelsAdded: [{ message: { id: 'a' }, labelIds: ['STARRED'] }],
        labelsRemoved: [{ message: { id: 'rescued' }, labelIds: ['SPAM'] }],
        messagesDeleted: [{ message: { id: 'b' } }],
      }),
    );
    for (let run = 0; run < 2; run++) {
      store.db.prepare("UPDATE sync_state SET history_id = '100'").run();
      await sync(client);
      expect(rows().map((r) => r.id)).toEqual(['a', 'c', 'rescued']);
      expect(rows()[0]?.labels).toBe('["INBOX","STARRED"]');
      expect(checkpoint()).toBe('200');
    }
  });

  it('keeps the checkpoint when a later page fails', async () => {
    const client = mailbox([]);
    await sync(client);
    client.history
      .mockResolvedValueOnce({ ...page('200'), nextPageToken: 'next' })
      .mockRejectedValueOnce(new GmailApiError('unavailable'));
    await expect(sync(client)).rejects.toThrow('unavailable');
    expect(checkpoint()).toBe('100');
  });

  it('scans again when the checkpoint has expired, reaching back to the last check', async () => {
    const client = mailbox([mail('a')]);
    await sync(client);
    store.db.prepare('UPDATE sync_state SET last_sync_at = ?').run(NOW - 20 * 86_400_000);
    client.add(mail('b'));
    client.history.mockRejectedValue(new GmailApiError('not_found'));
    client.currentHistoryId.mockResolvedValue('900');
    expect(await sync(client)).toBe(1);
    expect(client.listMessageIds).toHaveBeenLastCalledWith(NOW - 20 * 86_400_000, undefined);
    expect(checkpoint()).toBe('900');
  });

  it('skips the scan when the history window is zero', async () => {
    writeSettings(store.db, { historyDays: 0 });
    const client = mailbox([mail('a')]);
    await sync(client);
    expect(client.listMessageIds).not.toHaveBeenCalled();
    expect(checkpoint()).toBe('100');
  });
});

describe('message fields', () => {
  it('reads sender and subject and honours the snippet length', () => {
    expect(parseMessage(mail('a'), 7)).toMatchObject({
      sender: 'asha@example.com',
      senderName: 'Asha Rao',
      subject: 'Subject a',
      snippet: 'Hello &',
    });
    expect(parseMessage(mail('a'), 0).snippet).toBe('');
  });

  it('decodes encoded headers', () => {
    expect(decodeHeader('=?UTF-8?B?4oK5IDUwMA==?= =?utf-8?Q?_due?=')).toBe('₹ 500 due');
  });
});

describe('Gmail requests', () => {
  it('retries when rate limited and rejects an unexpected reply', async () => {
    const get = vi
      .fn()
      .mockRejectedValueOnce({ response: { status: 429 } })
      .mockResolvedValueOnce({ historyId: '5' })
      .mockResolvedValueOnce({ historyId: 'not-a-number' });
    const client = createGmailClient(get, () => Promise.resolve());
    expect(await client.currentHistoryId()).toBe('5');
    await expect(client.currentHistoryId()).rejects.toThrow('rejected');
    expect(get).toHaveBeenCalledTimes(3);
  });

  it('spaces requests to stay within the quota', async () => {
    let time = 0;
    const client = createGmailClient(
      () => Promise.resolve(mail('a')),
      (ms) => {
        time += ms;
        return Promise.resolve();
      },
      () => time,
    );
    for (let i = 0; i < 500; i++) await client.metadata('a');
    // 500 messages cost 10,000 units, which is two minutes at 5,000 a minute.
    expect(time).toBeGreaterThan(110_000);
    expect(time).toBeLessThan(125_000);
  });

  it('maps failures to codes', () => {
    expect(toApiError({ response: { status: 401 } }).code).toBe('auth');
    expect(toApiError({ response: { status: 400, data: { error: 'invalid_grant' } } }).code).toBe('auth');
    expect(
      toApiError({ response: { status: 403, data: { error: { errors: [{ reason: 'userRateLimitExceeded' }] } } } }).code,
    ).toBe('rate_limited');
    expect(toApiError({ response: { status: 403 } }).code).toBe('rejected');
    expect(toApiError(new Error('offline')).code).toBe('unavailable');
  });
});

describe('sync service', () => {
  it('waits longer after failures, and reports low disk space', async () => {
    let time = NOW;
    const client = mailbox([]);
    client.currentHistoryId.mockRejectedValue(new GmailApiError('unavailable'));
    const onAuthFailure = vi.fn(() => Promise.resolve());
    const service = createSyncService({
      db: store.db,
      log: () => undefined,
      client: () => Promise.resolve(client),
      onAuthFailure,
      freeBytes: () => 10,
      now: () => time,
    });
    await service.run();
    await service.run();
    expect(client.currentHistoryId).toHaveBeenCalledTimes(1);
    expect(service.status()).toMatchObject({ problem: 'unavailable', lowDisk: true, running: false });
    time += 60_000;
    client.currentHistoryId.mockRejectedValue(new GmailApiError('auth'));
    await service.run();
    expect(onAuthFailure).toHaveBeenCalledOnce();
  });

  it('runs one sync at a time', async () => {
    const client = mailbox([mail('a')]);
    const service = createSyncService({
      db: store.db,
      log: () => undefined,
      client: () => Promise.resolve(client),
      onAuthFailure: () => Promise.resolve(),
      freeBytes: () => 2e9,
    });
    await Promise.all([service.run(), service.run(true)]);
    expect(client.currentHistoryId).toHaveBeenCalledOnce();
  });
});
