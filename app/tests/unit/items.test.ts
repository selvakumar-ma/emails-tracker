import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decideAlert, inQuietHours, nextMorning } from '../../src/main/alerts/policy';
import { createAlertService, type Notice } from '../../src/main/alerts/service';
import { actOnItem, itemDetail, listItems } from '../../src/main/items/items';
import { listRules, proposals, removeRule, senderEffect, step } from '../../src/main/items/preferences';
import type { KeyProtector } from '../../src/main/storage/keys';
import { readSettings, writeSettings } from '../../src/main/storage/settings';
import { openStore, type Store } from '../../src/main/storage/store';

const protector: KeyProtector = {
  isAvailable: () => Promise.resolve(true),
  encrypt: (plain) => Promise.resolve(Buffer.from(plain)),
  decrypt: (data) => Promise.resolve(data.toString()),
};
/** 12:00 and 23:00 in India. */
const NOON = Date.UTC(2026, 11, 29, 6, 30);
const NIGHT = Date.UTC(2026, 11, 29, 17, 30);
const HOUR = 3_600_000;

let dir: string;
let store: Store;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-items-'));
  store = await openStore(join(dir, 'data'), protector, () => undefined);
  store.db
    .prepare("INSERT INTO accounts (email, scopes, status, created_at) VALUES ('me@gmail.com', '', 'connected', 1)")
    .run();
  writeSettings(store.db, { alertsSince: 1, digestTime: '23:59' });
});
afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

function add(id: string, level: string, receivedAt = NOON - 1000, sender = 'boss@example.com'): void {
  const { lastInsertRowid } = store.db
    .prepare(
      `INSERT INTO messages (account_id, gmail_message_id, thread_id, sender, sender_name, subject, snippet, received_at, label_ids_json)
       VALUES (1, ?, 'thread1', ?, 'Boss', ?, 'secret preview', ?, '[]')`,
    )
    .run(id, sender, `Subject ${id}`, receivedAt);
  store.db
    .prepare(
      `INSERT INTO classifications (message_id, level, confidence, rationale, due_basis, action_requested,
         security_related, model_version, prompt_version, created_at)
       VALUES (?, ?, 'high', 'Because.', 'none', 0, 0, 'm:1', 'p1', 1)`,
    )
    .run(lastInsertRowid, level);
}

function alerting(start = NOON) {
  const clock = { time: start };
  const show = vi.fn<(notice: Notice) => Promise<boolean>>().mockResolvedValue(true);
  const service = createAlertService({ db: store.db, log: () => undefined, show, now: () => clock.time });
  return { service, show, clock };
}

describe('alert policy', () => {
  it('alerts only Critical and High, and waits out quiet hours', () => {
    const settings = readSettings(store.db);
    expect(decideAlert('high', settings, NOON)).toBe('alert');
    expect(decideAlert('normal', settings, NOON)).toBe('none');
    expect(decideAlert('uncertain', settings, NOON)).toBe('none');
    expect(decideAlert('critical', settings, NIGHT)).toBe('hold');
    expect(decideAlert('critical', { ...settings, criticalBreaksQuiet: true }, NIGHT)).toBe('alert');
    expect(inQuietHours(NIGHT, settings)).toBe(true);
    expect(nextMorning(NOON, settings)).toBe(Date.UTC(2026, 11, 30, 1, 30));
  });
});

describe('alerts', () => {
  it('announces a message once, with sender and subject only', async () => {
    add('a', 'high');
    const { service, show } = alerting();
    await service.run();
    await service.run();
    expect(show).toHaveBeenCalledExactlyOnceWith({ title: 'HIGH · Boss', body: 'Subject a', itemId: 'a' });
  });

  it('groups more than three, and skips old mail', async () => {
    for (const id of ['a', 'b', 'c', 'd']) add(id, 'critical');
    add('old', 'critical', NOON - 25 * HOUR);
    const { service, show } = alerting();
    await service.run();
    expect(show).toHaveBeenCalledOnce();
    expect(show.mock.calls[0]?.[0].title).toBe('4 emails need attention');
  });

  it('never announces mail from before alerts first started', async () => {
    writeSettings(store.db, { alertsSince: 0 });
    add('a', 'critical');
    const { service, show } = alerting();
    await service.run();
    expect(show).not.toHaveBeenCalled();
  });

  it('retries a refused notification three times at most', async () => {
    add('a', 'high');
    const { service, show } = alerting();
    show.mockResolvedValue(false);
    for (let i = 0; i < 5; i++) await service.run();
    expect(show).toHaveBeenCalledTimes(3);
    expect(service.failed()).toBe(true);
  });

  it('stays quiet while snoozed and announces again afterwards', async () => {
    add('a', 'high');
    const { service, show, clock } = alerting();
    await service.run();
    actOnItem(store.db, 'a', { type: 'snooze', until: NOON + HOUR }, NOON);
    await service.run();
    expect(show).toHaveBeenCalledTimes(1);
    clock.time = NOON + HOUR + 1;
    await service.run();
    expect(show).toHaveBeenCalledTimes(2);
  });

  it('sends the digest once a day', async () => {
    writeSettings(store.db, { digestTime: '08:00', alertHigh: false });
    add('a', 'high');
    const { service, show } = alerting();
    await service.run();
    await service.run();
    expect(show).toHaveBeenCalledExactlyOnceWith({ title: 'Daily digest', body: '0 critical, 1 high, 0 to check.' });
  });
});

describe('corrections', () => {
  it('moves one message without creating a rule', () => {
    add('a', 'normal');
    actOnItem(store.db, 'a', { type: 'more_important' });
    expect(listItems(store.db)[0]).toMatchObject({ level: 'high', userLevel: 'high' });
    expect(listRules(store.db)).toEqual([]);
    expect(step('low', false)).toBe('low');
    expect(step('uncertain', true)).toBe('high');
  });

  it('creates and removes a sender rule, and proposes one after three corrections', () => {
    for (const id of ['a', 'b', 'c']) {
      add(id, 'high');
      actOnItem(store.db, id, { type: 'less_important' });
    }
    expect(proposals(store.db)).toEqual([{ sender: 'boss@example.com', effect: 'at_most_low', count: 3 }]);
    actOnItem(store.db, 'a', { type: 'sender_important' });
    expect(senderEffect(store.db, 'boss@example.com')).toBe('at_least_high');
    expect(proposals(store.db)).toEqual([]);
    removeRule(store.db, listRules(store.db)[0]?.id ?? 0);
    expect(senderEffect(store.db, 'boss@example.com')).toBeUndefined();
  });

  it('links to the message in Gmail and records what was done', () => {
    add('a', 'high');
    actOnItem(store.db, 'a', { type: 'handled' });
    const detail = itemDetail(store.db, 'a');
    expect(detail?.url).toBe('https://mail.google.com/mail/?authuser=me%40gmail.com#all/thread1');
    expect(detail?.events.map((event) => event.type)).toContain('item_handled');
    expect(detail?.item.handledAt).not.toBeNull();
  });
});
