import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { GmailError } from './errors';

const PAGE =
  '<!doctype html><meta charset="utf-8"><title>Gmail Office Assistant</title><p>You can close this tab and return to the app.</p>';

/**
 * Listens on 127.0.0.1 for one sign-in redirect. Requests with the wrong host, path or state are
 * ignored, so another page cannot end or hijack the sign-in. The port closes as soon as it is done.
 */
export async function awaitAuthorizationCode(
  state: string,
  openBrowser: (redirectUri: string) => Promise<void>,
  timeoutMs = 300_000,
): Promise<{ code: string; redirectUri: string }> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const host = `127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const redirectUri = `http://${host}`;
  let timer: NodeJS.Timeout | undefined;

  try {
    const code = new Promise<string>((resolve, reject) => {
      timer = setTimeout(() => {
        reject(new GmailError('timeout'));
      }, timeoutMs);
      server.on('request', (request, response) => {
        const url = new URL(request.url ?? '/', redirectUri);
        const expected =
          request.method === 'GET' &&
          request.headers.host === host &&
          url.pathname === '/' &&
          url.searchParams.get('state') === state;
        if (!expected) {
          response.writeHead(404, { Connection: 'close' }).end();
          return;
        }
        response
          .writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': "default-src 'none'",
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer',
            'X-Content-Type-Options': 'nosniff',
            Connection: 'close',
          })
          .end(PAGE);
        const received = url.searchParams.get('code');
        if (received) resolve(received);
        else reject(new GmailError('denied'));
      });
    });
    const [received] = await Promise.all([code, openBrowser(redirectUri)]);
    return { code: received, redirectUri };
  } finally {
    clearTimeout(timer);
    server.close();
  }
}
