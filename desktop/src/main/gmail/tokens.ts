import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { KeyProtector } from '../../../../core/storage/keys';

export const TOKEN_FILE = 'gmail.token';
export const REVOKE_FILE = 'gmail.revoke';

/** Refresh tokens live only in files encrypted by the operating system, never in the database or logs. */
export function createTokenStore(directory: string, protector: KeyProtector) {
  const current = join(directory, TOKEN_FILE);
  const pending = join(directory, REVOKE_FILE);
  const read = async (file: string): Promise<string | undefined> => {
    if (!existsSync(file)) return undefined;
    try {
      return await protector.decrypt(readFileSync(file));
    } catch {
      return undefined;
    }
  };
  return {
    load: () => read(current),
    async save(token: string): Promise<void> {
      mkdirSync(directory, { recursive: true });
      writeFileSync(current, await protector.encrypt(token), { mode: 0o600 });
    },
    remove(): void {
      rmSync(current, { force: true });
    },
    /** Keeps the token only so that revocation can be retried when back online. */
    deferRevocation(): void {
      if (existsSync(current)) renameSync(current, pending);
    },
    loadPending: () => read(pending),
    removePending(): void {
      rmSync(pending, { force: true });
    },
  };
}

export type TokenStore = ReturnType<typeof createTokenStore>;
