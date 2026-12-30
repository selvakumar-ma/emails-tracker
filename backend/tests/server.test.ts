import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDatabase, type Db } from '../../core/storage/database';
import { channels, type Item, type ItemDetail } from '../../shared/api';
import { demoApi } from '../src/api';
import { createAuth } from '../src/auth';
import { samples, seedDemo } from '../src/demo';
import { createHandler } from '../src/http';

const origin = 'https://demo.example';
const password = 'a-long-demo-password';
const folder = mkdtempSync(join(tmpdir(), 'demo-test-'));
let db: Db;
let server: Server;
let base: string;
let token: string;

const post = (path: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> =>
  fetch(base + path, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  const response = await post(`/rpc/${channel}`, { args }, { Authorization: `Bearer ${token}` });
  expect(response.status).toBe(200);
  return ((await response.json()) as { result: T }).result;
}

beforeAll(async () => {
  db = openDatabase(join(folder, 'demo.db'), randomBytes(32).toString('hex'));
  seedDemo(db);
  server = createServer(createHandler({ auth: createAuth(password), calls: demoApi(db), origin }));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  token = ((await (await post('/login', { password })).json()) as { token: string }).token;
});

afterAll(() => {
  server.close();
  db.close();
  rmSync(folder, { recursive: true, force: true });
});

describe('access', () => {
  it('rejects a wrong password, a missing or altered token, and another site', async () => {
    expect((await post('/login', { password: 'wrong' })).status).toBe(401);
    expect((await post(`/rpc/${channels.itemsList}`, { args: [] })).status).toBe(401);
    const altered = { Authorization: `Bearer 9${token}` };
    expect((await post(`/rpc/${channels.itemsList}`, { args: [] }, altered)).status).toBe(401);
    const elsewhere = await post('/login', { password }, { Origin: 'https://evil.test' });
    expect(elsewhere.status).toBe(403);
  });

  it('expires a session', () => {
    const auth = createAuth(password);
    const session = auth.signIn(password, 0) ?? '';
    expect(auth.valid(session, 1000)).toBe(true);
    expect(auth.valid(session, 9 * 3_600_000)).toBe(false);
  });

  it('has no desktop-only calls, and refuses large or malformed input', async () => {
    const headers = { Authorization: `Bearer ${token}` };
    for (const channel of [channels.dataDelete, channels.gmailConnect, channels.backupRestore, 'constructor']) {
      expect((await post(`/rpc/${channel}`, { args: [] }, headers)).status).toBe(404);
    }
    expect((await post(`/rpc/${channels.itemsList}`, 'x'.repeat(20_000), headers)).status).toBe(400);
    expect((await post(`/rpc/${channels.itemDetail}`, { args: ["' OR 1=1"] }, headers)).status).toBe(400);
  });
});

describe('demo mailbox', () => {
  it('lists the sample mail, acts on it and resets', async () => {
    const items = await call<Item[]>(channels.itemsList);
    expect(items).toHaveLength(samples.length);
    expect(items[0]).toMatchObject({ id: 'demo-1', level: 'critical' });
    await call(channels.itemAct, 'demo-1', { type: 'handled' });
    expect((await call<ItemDetail>(channels.itemDetail, 'demo-1')).item.handledAt).not.toBeNull();
    expect((await call<ItemDetail>(channels.itemDetail, 'demo-1')).url).toBe('');
    await call(channels.demoReset);
    expect((await call<ItemDetail>(channels.itemDetail, 'demo-1')).item.handledAt).toBeNull();
  });
});
