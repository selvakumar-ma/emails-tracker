import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import { z } from 'zod';
import type { Call } from './api';
import type { Auth } from './auth';

const MAX_BODY_BYTES = 10_000;
const signInBody = z.strictObject({ password: z.string().max(200) });
const callBody = z.strictObject({ args: z.array(z.unknown()).max(3) });

export interface Options {
  auth: Auth;
  calls: Map<string, Call>;
  /** The one web address allowed to call this server, such as https://name.vercel.app */
  origin: string;
  log?: (code: string) => void;
}

/** Counts requests in a one-minute window. */
function limiter(max: number): { full: () => boolean; count: () => void } {
  let start = 0;
  let used = 0;
  const roll = (): void => {
    if (Date.now() - start < 60_000) return;
    start = Date.now();
    used = 0;
  };
  return {
    full: () => {
      roll();
      return used >= max;
    },
    count: () => {
      roll();
      used++;
    },
  };
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > MAX_BODY_BYTES) throw new Error('too_large');
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

export function createHandler({ auth, calls, origin, log }: Options): RequestListener {
  // Shared by everyone: behind a hosting proxy the caller's address cannot be trusted.
  const failedSignIns = limiter(20);
  const requests = limiter(1200);

  const send = (response: ServerResponse, status: number, body?: unknown): void => {
    response.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Strict-Transport-Security': 'max-age=31536000',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
      'Access-Control-Allow-Origin': origin,
      Vary: 'Origin',
    });
    response.end(body === undefined ? undefined : JSON.stringify(body));
  };

  const answer = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const path = new URL(request.url ?? '/', 'http://server').pathname;
    if (request.method === 'GET' && path === '/health') {
      send(response, 200, { ok: true });
      return;
    }
    if (request.headers.origin !== origin) {
      send(response, 403, { error: 'forbidden' });
      return;
    }
    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '600',
        Vary: 'Origin',
      });
      response.end();
      return;
    }
    if (request.method !== 'POST' || !request.headers['content-type']?.startsWith('application/json')) {
      send(response, 405, { error: 'not_allowed' });
      return;
    }
    if (requests.full()) {
      send(response, 429, { error: 'too_many' });
      return;
    }
    requests.count();

    if (path === '/login') {
      if (failedSignIns.full()) {
        send(response, 429, { error: 'too_many' });
        return;
      }
      const token = auth.signIn(signInBody.parse(await readJson(request)).password);
      if (!token) {
        failedSignIns.count();
        log?.('sign_in_failed');
        send(response, 401, { error: 'wrong_password' });
        return;
      }
      send(response, 200, { token });
      return;
    }

    if (!auth.valid(request.headers.authorization?.replace(/^Bearer /, '') ?? '')) {
      send(response, 401, { error: 'signed_out' });
      return;
    }
    const call = path.startsWith('/rpc/') ? calls.get(path.slice('/rpc/'.length)) : undefined;
    if (!call) {
      send(response, 404, { error: 'not_found' });
      return;
    }
    const { args } = callBody.parse(await readJson(request));
    send(response, 200, { result: call(...args) });
  };

  return (request, response) => {
    answer(request, response).catch(() => {
      // Details stay on the server.
      log?.('bad_request');
      if (!response.headersSent) send(response, 400, { error: 'bad_request' });
    });
  };
}
