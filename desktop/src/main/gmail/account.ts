import type { ActionResult, ConnectionState, GmailStatus } from '../../../../shared/api';
import { recordAudit } from '../../../../core/storage/audit';
import type { Db } from '../../../../core/storage/database';
import type { Logger } from '../storage/logger';
import { GmailError } from './errors';
import { GMAIL_SCOPE, type GoogleGateway } from './google';
import type { TokenStore } from './tokens';

interface AccountRow {
  email: string;
  scopes: string;
  status: Exclude<ConnectionState, 'not_configured'>;
  last_refresh_at: number | null;
}

export interface AccountDeps {
  db: Db;
  tokens: TokenStore;
  log: Logger;
  /** Undefined until an OAuth client is configured. */
  google: GoogleGateway | undefined;
  /** Asked before a new address is saved. `replaces` means older mail data will be removed. */
  confirmAccount: (email: string, replaces: boolean) => Promise<boolean>;
  sleep?: (ms: number) => Promise<void>;
}

export function createAccountService(deps: AccountDeps) {
  const { db, tokens, log, google } = deps;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let busy = false;

  const account = (): AccountRow | undefined =>
    db.prepare('SELECT email, scopes, status, last_refresh_at FROM accounts').get() as AccountRow | undefined;

  const setStatus = (status: AccountRow['status']): void => {
    db.prepare('UPDATE accounts SET status = ?').run(status);
  };

  async function exclusive<T>(whenBusy: T, work: () => Promise<T>): Promise<T> {
    if (busy) return whenBusy;
    busy = true;
    try {
      return await work();
    } finally {
      busy = false;
    }
  }

  async function revokePending(): Promise<void> {
    const token = await tokens.loadPending();
    if (!token || !google) return;
    try {
      await google.revoke(token);
      tokens.removePending();
      recordAudit(db, { actor: 'system', eventType: 'token_revoked' });
    } catch {
      log('warn', 'revocation_pending');
    }
  }

  async function revokeQuietly(gateway: GoogleGateway, token: string): Promise<void> {
    try {
      await gateway.revoke(token);
    } catch {
      log('warn', 'revocation_failed');
    }
  }

  async function connect(gateway: GoogleGateway): Promise<ActionResult> {
    await revokePending();
    const grant = await gateway.signIn();
    if (!grant.scopes.includes(GMAIL_SCOPE)) {
      await revokeQuietly(gateway, grant.refreshToken);
      return 'scope_denied';
    }
    const existing = account();
    const same = existing?.email === grant.email;
    if (existing && !same && existing.status !== 'disconnected') {
      await revokeQuietly(gateway, grant.refreshToken);
      return 'other_account';
    }
    const alreadyConfirmed = same && existing.status !== 'disconnected';
    if (!alreadyConfirmed && !(await deps.confirmAccount(grant.email, existing !== undefined && !same))) {
      await revokeQuietly(gateway, grant.refreshToken);
      return 'cancelled';
    }
    await tokens.save(grant.refreshToken);
    // A leftover revocation would now end the new grant, so it is dropped.
    tokens.removePending();
    const now = Date.now();
    db.transaction(() => {
      if (existing && !same) db.prepare('DELETE FROM accounts').run();
      db.prepare(
        `INSERT INTO accounts (email, scopes, status, token_ref, created_at, last_refresh_at)
         VALUES (?, ?, 'connected', 'gmail.token', ?, ?)
         ON CONFLICT(email) DO UPDATE SET scopes = excluded.scopes, status = 'connected',
           token_ref = excluded.token_ref, last_refresh_at = excluded.last_refresh_at`,
      ).run(grant.email, grant.scopes.join(' '), now, now);
    })();
    recordAudit(db, { actor: 'user', eventType: 'account_connected' });
    return 'ok';
  }

  return {
    status(): GmailStatus {
      const row = account();
      if (!row || row.status === 'disconnected') return { state: google ? 'disconnected' : 'not_configured' };
      return {
        state: row.status,
        email: row.email,
        ...(row.last_refresh_at === null ? {} : { lastCheckedAt: row.last_refresh_at }),
      };
    },

    connect(): Promise<ActionResult> {
      return exclusive<ActionResult>('busy', async () => {
        if (!google) return 'not_configured';
        try {
          return await connect(google);
        } catch (error) {
          const code = error instanceof GmailError ? error.code : 'unknown';
          const reason = error instanceof GmailError ? error.reason : undefined;
          log('warn', 'connect_failed', { code: reason ?? code });
          if (reason === 'token.invalid_client') return 'bad_client';
          if (reason === 'profile.http_403') return 'api_disabled';
          return code === 'denied' || code === 'timeout' ? code : 'failed';
        }
      });
    },

    /** Confirms that access still works. A network failure leaves the status unchanged. */
    check(): Promise<void> {
      return exclusive(undefined, async () => {
        await revokePending();
        const row = account();
        if (!row || row.status === 'disconnected' || !google) return;
        if (!row.scopes.split(' ').includes(GMAIL_SCOPE)) {
          setStatus('scope_mismatch');
          return;
        }
        const needsReauth = (): void => {
          if (row.status === 'needs_reauth') return;
          setStatus('needs_reauth');
          recordAudit(db, { actor: 'system', eventType: 'reauth_required' });
        };
        const token = await tokens.load();
        if (!token) {
          needsReauth();
          return;
        }
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            await google.refresh(token);
            db.prepare("UPDATE accounts SET status = 'connected', last_refresh_at = ?").run(Date.now());
            return;
          } catch (error) {
            if (error instanceof GmailError && error.code === 'invalid_grant') {
              needsReauth();
              return;
            }
            if (attempt < 2) await sleep(1000 * 2 ** attempt);
          }
        }
        log('warn', 'check_unavailable');
      });
    },

    disconnect(deleteData: boolean): Promise<ActionResult> {
      return exclusive<ActionResult>('busy', async () => {
        if (!account()) return 'ok';
        setStatus('disconnected'); // stops any further use before the network call
        const token = await tokens.load();
        if (token && google) {
          try {
            await google.revoke(token);
            tokens.remove();
          } catch {
            tokens.deferRevocation();
          }
        } else {
          tokens.deferRevocation();
        }
        if (deleteData) db.prepare('DELETE FROM accounts').run();
        recordAudit(db, { actor: 'user', eventType: deleteData ? 'account_disconnected:data_deleted' : 'account_disconnected' });
        return 'ok';
      });
    },
  };
}

export type AccountService = ReturnType<typeof createAccountService>;
