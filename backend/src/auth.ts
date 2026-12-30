import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const SESSION_MS = 8 * 3_600_000;

const same = (a: string, b: string): boolean =>
  timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

export interface Auth {
  /** A session token, or undefined for a wrong password. */
  signIn: (password: string, now?: number) => string | undefined;
  valid: (token: string, now?: number) => boolean;
}

/** One shared demo password. The signing key lives only in memory, so a restart signs everyone out. */
export function createAuth(password: string): Auth {
  const key = randomBytes(32);
  const sign = (expires: string): string => createHmac('sha256', key).update(expires).digest('base64url');
  return {
    signIn: (given, now = Date.now()) => {
      if (!same(given, password)) return undefined;
      const expires = String(now + SESSION_MS);
      return `${expires}.${sign(expires)}`;
    },
    valid: (token, now = Date.now()) => {
      const [expires = '', signature = ''] = token.split('.');
      return same(signature, sign(expires)) && Number(expires) > now;
    },
  };
}
