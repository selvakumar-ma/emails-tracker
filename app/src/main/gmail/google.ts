import { randomBytes } from 'node:crypto';
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library';
import type { OAuthConfig } from './config';
import { failureReason, GmailError } from './errors';
import { awaitAuthorizationCode } from './loopback';

export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const PROFILE_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/profile';
const TIMEOUT_MS = 30_000;

export interface Grant {
  refreshToken: string;
  scopes: string[];
  email: string;
}

export interface GoogleGateway {
  signIn: () => Promise<Grant>;
  /** Throws GmailError 'invalid_grant' when access is gone, 'unavailable' when it cannot tell. */
  refresh: (refreshToken: string) => Promise<void>;
  revoke: (refreshToken: string) => Promise<void>;
}

/** Google's error code, without carrying the response (which may hold tokens) any further. */
function oauthError(error: unknown): string | undefined {
  const data = (error as { response?: { data?: { error?: unknown } } }).response?.data?.error;
  return typeof data === 'string' ? data : undefined;
}

export function createGoogleGateway(
  config: OAuthConfig,
  openBrowser: (url: string) => Promise<void>,
): GoogleGateway {
  const client = (redirectUri?: string): OAuth2Client =>
    new OAuth2Client({
      clientId: config.clientId,
      ...(config.clientSecret ? { clientSecret: config.clientSecret } : {}),
      ...(redirectUri ? { redirectUri } : {}),
      transporterOptions: { timeout: TIMEOUT_MS },
    });

  return {
    async signIn() {
      const state = randomBytes(32).toString('base64url');
      const { codeVerifier, codeChallenge } = await client().generateCodeVerifierAsync();
      if (!codeChallenge) throw new GmailError('unavailable');
      const { code, redirectUri } = await awaitAuthorizationCode(state, (uri) =>
        openBrowser(
          client(uri).generateAuthUrl({
            access_type: 'offline',
            prompt: 'consent',
            scope: [GMAIL_SCOPE],
            state,
            code_challenge: codeChallenge,
            code_challenge_method: CodeChallengeMethod.S256,
          }),
        ),
      );
      let step: 'token' | 'profile' = 'token';
      try {
        const oauth = client(redirectUri);
        const { tokens } = await oauth.getToken({ code, codeVerifier });
        if (!tokens.refresh_token) throw new GmailError('no_refresh_token');
        oauth.setCredentials(tokens);
        const scopes = (tokens.scope ?? '').split(' ').filter(Boolean);
        // Without the Gmail permission the profile cannot be read; the caller rejects the grant.
        if (!scopes.includes(GMAIL_SCOPE)) return { refreshToken: tokens.refresh_token, scopes, email: '' };
        step = 'profile';
        const profile = await oauth.request<{ emailAddress: string }>({ url: PROFILE_URL });
        return { refreshToken: tokens.refresh_token, scopes, email: profile.data.emailAddress };
      } catch (error) {
        if (error instanceof GmailError) throw error;
        throw new GmailError('unavailable', failureReason(step, error));
      }
    },

    async refresh(refreshToken) {
      const oauth = client();
      oauth.setCredentials({ refresh_token: refreshToken });
      try {
        await oauth.getAccessToken();
      } catch (error) {
        throw new GmailError(oauthError(error) === 'invalid_grant' ? 'invalid_grant' : 'unavailable');
      }
    },

    async revoke(refreshToken) {
      try {
        await client().revokeToken(refreshToken);
      } catch (error) {
        if (oauthError(error) === 'invalid_token') return; // already revoked
        throw new GmailError('unavailable');
      }
    },
  };
}
