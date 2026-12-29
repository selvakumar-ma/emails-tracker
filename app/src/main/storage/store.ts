import { join } from 'node:path';
import { recordAudit } from './audit';
import { deleteDatabaseFiles, openDatabase, type Db } from './database';
import { deleteKey, loadOrCreateDatabaseKey, type KeyProtector } from './keys';
import type { Logger } from './logger';

export interface Store {
  db: Db;
  /** Removes the database and its key. Revoke the Google token before calling (Phase 4). */
  deleteAll: () => void;
  close: () => void;
}

export async function openStore(dataDir: string, protector: KeyProtector, log: Logger): Promise<Store> {
  const databaseFile = join(dataDir, 'assistant.db');
  const keyFile = join(dataDir, 'database.key');
  const db = openDatabase(databaseFile, await loadOrCreateDatabaseKey(protector, keyFile, databaseFile));
  recordAudit(db, { actor: 'system', eventType: 'store_opened' });
  return {
    db,
    close: () => {
      if (db.open) db.close();
    },
    deleteAll: () => {
      if (db.open) db.close();
      deleteDatabaseFiles(databaseFile);
      deleteKey(keyFile);
      // The audit table is gone with the database, so the deletion is recorded in the log.
      log('info', 'data_deleted');
    },
  };
}
