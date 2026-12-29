import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3-multiple-ciphers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { recordAudit } from '../../src/main/storage/audit';
import { openDatabase } from '../../src/main/storage/database';
import type { KeyProtector } from '../../src/main/storage/keys';
import { createLogger } from '../../src/main/storage/logger';
import { purgeExpired } from '../../src/main/storage/retention';
import { readSettings, writeSettings } from '../../src/main/storage/settings';
import { openStore, type Store } from '../../src/main/storage/store';

// Stands in for Windows DPAPI: reversible, and the stored bytes differ from the key.
const protector: KeyProtector = {
  isAvailable: () => Promise.resolve(true),
  encrypt: (plain) => Promise.resolve(Buffer.from(plain).map((b) => b ^ 0x5a) as Buffer),
  decrypt: (data) => Promise.resolve(Buffer.from(data.map((b) => b ^ 0x5a)).toString()),
};

const SUBJECT = 'Quarterly salary review for Priya';
const DAY = 86_400_000;
let dir: string;
let store: Store | undefined;
const log = () => createLogger(join(dir, 'logs'));
const open = async (p = protector) => (store = await openStore(join(dir, 'data'), p, log()));
const file = (name: string) => join(dir, 'data', name);

function addMessage(s: Store, id: string, receivedAt: number): void {
  s.db.prepare(
    "INSERT OR IGNORE INTO accounts (id, email, scopes, status, created_at) VALUES (1, 'a@example.com', 'r', 'connected', 0)",
  ).run();
  s.db.prepare(
    `INSERT INTO messages (account_id, gmail_message_id, thread_id, sender, subject, snippet, received_at, label_ids_json)
     VALUES (1, ?, 't', 'boss@example.com', ?, '', ?, '[]')`,
  ).run(id, SUBJECT, receivedAt);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-'));
});
afterEach(() => {
  store?.close();
  store = undefined;
  rmSync(dir, { recursive: true, force: true });
});

describe('encryption', () => {
  it('writes no readable mail data or key to disk', async () => {
    const s = await open();
    addMessage(s, 'm1', Date.now());
    s.close();
    for (const name of readdirSync(join(dir, 'data'))) {
      const bytes = readFileSync(file(name));
      expect(bytes.includes(SUBJECT)).toBe(false);
      expect(bytes.includes('SQLite format 3')).toBe(false);
    }
    expect(readFileSync(file('database.key')).toString()).not.toMatch(/^[0-9a-f]{64}$/);
  });

  it('cannot be opened without the key or with a wrong one', async () => {
    (await open()).close();
    const plain = new Database(file('assistant.db'));
    expect(() => plain.prepare('SELECT * FROM settings').all()).toThrow();
    plain.close();
    expect(() => openDatabase(file('assistant.db'), '0'.repeat(64))).toThrow('db_unreadable');
  });

  it('keeps data across restarts', async () => {
    const first = await open();
    writeSettings(first.db, { retentionDays: 30 });
    first.close();
    expect(readSettings((await open()).db).retentionDays).toBe(30);
  });

  it('refuses to start without the key store', async () => {
    await expect(open({ ...protector, isAvailable: () => Promise.resolve(false) })).rejects.toThrow(
      'key_store_unavailable',
    );
    expect(existsSync(file('assistant.db'))).toBe(false);
  });

  it('does not replace a missing or damaged key', async () => {
    (await open()).close();
    writeFileSync(file('database.key'), 'damaged');
    await expect(open()).rejects.toThrow('key_unreadable');
    rmSync(file('database.key'));
    await expect(open()).rejects.toThrow('key_missing');
    expect(existsSync(file('assistant.db'))).toBe(true);
  });
});

describe('logs and audit trail', () => {
  it('never logs free text', () => {
    log()('info', 'sync_done', { messageId: SUBJECT, code: 'boss@example.com', count: 2 });
    log()('info', SUBJECT);
    const text = readFileSync(join(dir, 'logs', 'app.log'), 'utf8');
    expect(text).not.toContain('salary');
    expect(text).not.toContain('boss@');
    expect(text).toContain('"count":2');
  });

  it('rejects addresses and subjects in audit events', async () => {
    const { db } = await open();
    expect(() => {
      recordAudit(db, { actor: 'system', eventType: 'alert_shown', messageId: 'boss@example.com' });
    }).toThrow();
    expect(() => {
      recordAudit(db, { actor: 'system', eventType: SUBJECT });
    }).toThrow();
    recordAudit(db, { actor: 'system', eventType: 'alert_suppressed:quiet_hours', messageId: '18c2f' });
  });

  it('does not allow audit rows to be rewritten', async () => {
    const { db } = await open();
    expect(() => db.prepare("UPDATE audit_events SET actor = 'user'").run()).toThrow('append-only');
  });
});

describe('settings and retention', () => {
  it('starts from the approved defaults and rejects bad input', async () => {
    const { db } = await open();
    expect(readSettings(db)).toMatchObject({ historyDays: 7, quietStart: '22:00', retentionDays: 90 });
    expect(() => writeSettings(db, { quietStart: '25:00' })).toThrow();
    expect(() => writeSettings(db, { unknown: true })).toThrow();
    db.prepare("INSERT INTO settings VALUES ('digestTime', 'not json')").run();
    expect(readSettings(db).digestTime).toBe('08:00');
  });

  it('removes expired mail but keeps feedback', async () => {
    const s = await open();
    const now = Date.now();
    addMessage(s, 'old', now - 91 * DAY);
    addMessage(s, 'new', now - DAY);
    s.db.prepare("INSERT INTO feedback (gmail_message_id, type, created_at) VALUES ('old', 'useful', 0)").run();
    recordAudit(s.db, { actor: 'system', eventType: 'sync_done' }, now - 366 * DAY);
    expect(purgeExpired(s.db, now)).toEqual({ messages: 1, audit: 1 });
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM feedback').get()).toEqual({ n: 1 });
  });
});

describe('delete all data', () => {
  it('leaves no database or key and records the deletion', async () => {
    const s = await open();
    addMessage(s, 'm1', Date.now());
    s.deleteAll();
    expect(readdirSync(join(dir, 'data'))).toEqual([]);
    expect(readFileSync(join(dir, 'logs', 'app.log'), 'utf8')).toContain('data_deleted');
  });
});
