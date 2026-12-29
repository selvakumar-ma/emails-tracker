import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccountService } from '../../src/main/gmail/account';
import { loadOAuthConfig } from '../../src/main/gmail/config';
import { failureReason, GmailError } from '../../src/main/gmail/errors';
import { GMAIL_SCOPE, type Grant, type GoogleGateway } from '../../src/main/gmail/google';
import { awaitAuthorizationCode } from '../../src/main/gmail/loopback';
import { createTokenStore } from '../../src/main/gmail/tokens';
import type { KeyProtector } from '../../src/main/storage/keys';
import { openStore, type Store } from '../../src/main/storage/store';

const protector: KeyProtector = {
  isAvailable: () => Promise.resolve(true),
  encrypt: (plain) => Promise.resolve(Buffer.from(plain).map((b) => b ^ 0x5a) as Buffer),
  decrypt: (data) => Promise.resolve(Buffer.from(data.map((b) => b ^ 0x5a)).toString()),
};
const grant = (email = 'me@gmail.com'): Grant => ({ refreshToken: 'refresh-secret-123', scopes: [GMAIL_SCOPE], email });

let dir: string;
let store: Store;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-gmail-'));
  store = await openStore(join(dir, 'data'), protector, () => undefined);
});
afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

function setup() {
  const google = {
    signIn: vi.fn<GoogleGateway['signIn']>().mockResolvedValue(grant()),
    refresh: vi.fn<GoogleGateway['refresh']>().mockResolvedValue(),
    revoke: vi.fn<GoogleGateway['revoke']>().mockResolvedValue(),
  };
  const confirmAccount = vi.fn().mockResolvedValue(true);
  const service = createAccountService({
    db: store.db,
    tokens: createTokenStore(join(dir, 'data'), protector),
    log: () => undefined,
    google,
    confirmAccount,
    sleep: () => Promise.resolve(),
  });
  return { service, google, confirmAccount };
}
const files = () => readdirSync(join(dir, 'data'));

describe('connecting', () => {
  it('saves the account and keeps the token out of the database and plain files', async () => {
    const { service, confirmAccount } = setup();
    expect(await service.connect()).toBe('ok');
    expect(confirmAccount).toHaveBeenCalledWith('me@gmail.com', false);
    expect(service.status()).toMatchObject({ state: 'connected', email: 'me@gmail.com' });
    expect(readFileSync(join(dir, 'data', 'gmail.token')).includes('refresh-secret')).toBe(false);
    expect(JSON.stringify(store.db.prepare('SELECT * FROM accounts').all())).not.toContain('refresh-secret');
  });

  it('saves nothing when the user does not confirm', async () => {
    const { service, google, confirmAccount } = setup();
    confirmAccount.mockResolvedValue(false);
    expect(await service.connect()).toBe('cancelled');
    expect(google.revoke).toHaveBeenCalled();
    expect(files()).not.toContain('gmail.token');
    expect(service.status().state).toBe('disconnected');
  });

  it('refuses a second account and a grant without Gmail access', async () => {
    const { service, google } = setup();
    await service.connect();
    google.signIn.mockResolvedValueOnce(grant('other@gmail.com'));
    expect(await service.connect()).toBe('other_account');
    google.signIn.mockResolvedValueOnce({ ...grant(), scopes: [] });
    expect(await service.connect()).toBe('scope_denied');
    expect(service.status().email).toBe('me@gmail.com');
  });

  it('reports a declined sign-in', async () => {
    const { service, google } = setup();
    google.signIn.mockRejectedValue(new GmailError('denied'));
    expect(await service.connect()).toBe('denied');
  });
});

describe('checking access', () => {
  it('asks for reauthorisation only when the grant is gone', async () => {
    const { service, google } = setup();
    await service.connect();
    google.refresh.mockRejectedValue(new GmailError('unavailable'));
    await service.check();
    expect(google.refresh).toHaveBeenCalledTimes(3);
    expect(service.status().state).toBe('connected');
    google.refresh.mockReset().mockRejectedValue(new GmailError('invalid_grant'));
    await service.check();
    expect(google.refresh).toHaveBeenCalledTimes(1);
    expect(service.status().state).toBe('needs_reauth');
  });
});

describe('disconnecting', () => {
  it('revokes and removes the token', async () => {
    const { service, google } = setup();
    await service.connect();
    expect(await service.disconnect(true)).toBe('ok');
    expect(google.revoke).toHaveBeenCalledWith('refresh-secret-123');
    expect(files()).not.toContain('gmail.token');
    expect(store.db.prepare('SELECT COUNT(*) AS n FROM accounts').get()).toEqual({ n: 0 });
  });

  it('retries revocation later when offline', async () => {
    const { service, google } = setup();
    await service.connect();
    google.revoke.mockRejectedValueOnce(new GmailError('unavailable'));
    await service.disconnect(false);
    expect(files()).toContain('gmail.revoke');
    expect(service.status().state).toBe('disconnected');
    await service.check();
    expect(files()).not.toContain('gmail.revoke');
  });
});

describe('sign-in listener', () => {
  it('ignores wrong requests and returns the code for the right state', async () => {
    const statuses: number[] = [];
    const result = await awaitAuthorizationCode('expected', async (uri) => {
      for (const path of ['/?state=wrong&code=bad', '/other?state=expected&code=bad', '/?state=expected&code=good']) {
        statuses.push((await fetch(uri + path)).status);
      }
      expect(uri).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    });
    expect(result.code).toBe('good');
    expect(statuses).toEqual([404, 404, 200]);
    await expect(fetch(result.redirectUri)).rejects.toThrow();
  });

  it('reports a refusal and a timeout', async () => {
    await expect(
      awaitAuthorizationCode('s', async (uri) => {
        await fetch(`${uri}/?state=s&error=access_denied`);
      }),
    ).rejects.toThrow('denied');
    await expect(awaitAuthorizationCode('s', () => Promise.resolve(), 20)).rejects.toThrow('timeout');
  });
});

describe('client configuration', () => {
  it('rejects placeholders and accepts a real-looking client', () => {
    const file = join(dir, 'oauth.env');
    expect(loadOAuthConfig([file])).toBeUndefined();
    writeFileSync(file, readFileSync('.env.example'));
    expect(loadOAuthConfig([file])).toBeUndefined();
    writeFileSync(file, 'GOOGLE_OAUTH_CLIENT_ID=123-abc.apps.googleusercontent.com\n');
    expect(loadOAuthConfig([file])).toEqual({ clientId: '123-abc.apps.googleusercontent.com', clientSecret: undefined });
  });
});

describe('failureReason', () => {
  it('keeps only the error name or status', () => {
    const rejected = { response: { status: 401, data: { error: 'invalid_client', access_token: 'secret' } } };
    expect(failureReason('token', rejected)).toBe('token.invalid_client');
    expect(failureReason('profile', { response: { status: 403, data: { error: { message: 'x' } } } })).toBe(
      'profile.http_403',
    );
    expect(failureReason('token', { code: 'ENOTFOUND' })).toBe('token.ENOTFOUND');
  });
});
