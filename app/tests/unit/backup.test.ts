import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBackup, restoreBackup } from '../../src/main/backup';
import { listRules, setRule } from '../../src/main/items/preferences';
import type { KeyProtector } from '../../src/main/storage/keys';
import { readSettings, writeSettings } from '../../src/main/storage/settings';
import { openStore, type Store } from '../../src/main/storage/store';

const protector: KeyProtector = {
  isAvailable: () => Promise.resolve(true),
  encrypt: (plain) => Promise.resolve(Buffer.from(plain)),
  decrypt: (data) => Promise.resolve(data.toString()),
};

let dir: string;
const open = (name: string): Promise<Store> => openStore(join(dir, name), protector, () => undefined);
let first: Store;
let second: Store;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-backup-'));
  first = await open('first');
  second = await open('second');
});
afterEach(() => {
  first.close();
  second.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('backup and restore', () => {
  it('carries rules and settings to a fresh install, and nothing else', () => {
    setRule(first.db, 'boss@example.com', 'at_least_high');
    writeSettings(first.db, { quietStart: '21:00', model: 'private-model', alertsSince: 5 });
    const text = createBackup(first.db);
    expect(text).not.toContain('private-model');
    expect(restoreBackup(second.db, text)).toBe(1);
    expect(readSettings(second.db)).toMatchObject({ quietStart: '21:00', model: '', alertsSince: 0 });
    expect(listRules(second.db)).toMatchObject([{ sender: 'boss@example.com', effect: 'at_least_high' }]);
  });

  it('applies nothing from a damaged or altered file', () => {
    const good = JSON.parse(createBackup(first.db)) as Record<string, unknown>;
    for (const bad of [
      'not json',
      JSON.stringify({ ...good, extra: 1 }),
      JSON.stringify({ ...good, rules: [{ sender: 'a@b.c', effect: 'delete_all' }] }),
      JSON.stringify({ ...good, settings: { timeZone: 'Nowhere/Town' } }),
    ]) {
      expect(restoreBackup(second.db, bad)).toBeUndefined();
    }
    expect(listRules(second.db)).toEqual([]);
  });
});
