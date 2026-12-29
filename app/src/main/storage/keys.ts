import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Operating-system encryption. In the app this is Electron safeStorage (Windows DPAPI). */
export interface KeyProtector {
  isAvailable: () => Promise<boolean>;
  encrypt: (plain: string) => Promise<Buffer>;
  decrypt: (encrypted: Buffer) => Promise<string>;
}

export class StorageError extends Error {
  constructor(readonly code: 'key_store_unavailable' | 'key_missing' | 'key_unreadable' | 'db_unreadable' | 'db_newer') {
    super(code);
    this.name = 'StorageError';
  }
}

/**
 * Returns the database key, creating it only when there is no database yet.
 * A missing key beside an existing database is an error: a new key would orphan the data.
 */
export async function loadOrCreateDatabaseKey(
  protector: KeyProtector,
  keyFile: string,
  databaseFile: string,
): Promise<string> {
  if (!(await protector.isAvailable())) throw new StorageError('key_store_unavailable');

  if (existsSync(keyFile)) {
    let key: string;
    try {
      key = await protector.decrypt(readFileSync(keyFile));
    } catch {
      throw new StorageError('key_unreadable');
    }
    if (!/^[0-9a-f]{64}$/.test(key)) throw new StorageError('key_unreadable');
    return key;
  }

  if (existsSync(databaseFile)) throw new StorageError('key_missing');

  const key = randomBytes(32).toString('hex');
  mkdirSync(dirname(keyFile), { recursive: true });
  writeFileSync(keyFile, await protector.encrypt(key), { mode: 0o600, flag: 'wx' });
  return key;
}

export function deleteKey(keyFile: string): void {
  rmSync(keyFile, { force: true });
}
