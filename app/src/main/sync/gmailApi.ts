import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import type { OAuthConfig } from '../gmail/config';

const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
const TIMEOUT_MS = 30_000;
const ATTEMPTS = 5;
/** Quota units per call. The limit is 6,000 a minute; the app spends at most 5,000. */
const COST = { profile: 1, list: 5, history: 2, get: 20 };
const MS_PER_UNIT = 60_000 / 5_000;
const BURST_MS = 5_000;

export type ApiErrorCode = 'auth' | 'not_found' | 'rate_limited' | 'unavailable' | 'rejected';

export class GmailApiError extends Error {
  constructor(readonly code: ApiErrorCode) {
    super(code);
    this.name = 'GmailApiError';
  }
}

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const labels = z.array(z.string().max(256)).default([]);
const profileSchema = z.object({ historyId: z.string().regex(/^\d+$/) });
const listSchema = z.object({
  messages: z.array(z.object({ id })).default([]),
  nextPageToken: z.string().optional(),
});
const changed = z.object({ message: z.object({ id }) });
const relabelled = changed.extend({ labelIds: labels });
const historySchema = z.object({
  historyId: z.string().regex(/^\d+$/),
  nextPageToken: z.string().optional(),
  history: z
    .array(
      z.object({
        messagesAdded: z.array(changed).default([]),
        messagesDeleted: z.array(changed).default([]),
        labelsAdded: z.array(relabelled).default([]),
        labelsRemoved: z.array(relabelled).default([]),
      }),
    )
    .default([]),
});
const messageSchema = z.object({
  id,
  threadId: id,
  labelIds: labels,
  snippet: z.string().default(''),
  internalDate: z.string().regex(/^\d+$/),
  payload: z
    .object({ headers: z.array(z.object({ name: z.string(), value: z.string() })).default([]) })
    .default({ headers: [] }),
});

export interface MessagePart {
  mimeType?: string | undefined;
  filename?: string | undefined;
  headers?: { name: string; value: string }[] | undefined;
  body?: { data?: string | undefined } | undefined;
  parts?: MessagePart[] | undefined;
}
const part: z.ZodType<MessagePart> = z.lazy(() =>
  z.object({
    mimeType: z.string().optional(),
    filename: z.string().optional(),
    headers: z.array(z.object({ name: z.string(), value: z.string() })).optional(),
    body: z.object({ data: z.string().optional() }).optional(),
    parts: z.array(part).optional(),
  }),
);
const fullSchema = z.object({ id, payload: part });
const searchSchema = z.object({ messages: z.array(z.object({ id })).default([]) });

export type FullMessage = z.infer<typeof fullSchema>;
export type MessageMetadata = z.infer<typeof messageSchema>;
export type HistoryPage = z.infer<typeof historySchema>;

export interface GmailClient {
  currentHistoryId: () => Promise<string>;
  listMessageIds: (afterMs: number, pageToken?: string) => Promise<{ ids: string[]; nextPageToken?: string | undefined }>;
  history: (startHistoryId: string, pageToken?: string) => Promise<HistoryPage>;
  metadata: (messageId: string) => Promise<MessageMetadata>;
  fullMessage: (messageId: string) => Promise<FullMessage>;
  /** Whether the user has ever sent mail to this address. */
  hasSentTo: (address: string) => Promise<boolean>;
}

/** Sends one authorised GET request and returns the parsed JSON body. */
export type GetJson = (url: string) => Promise<unknown>;

export function authorizedGet(config: OAuthConfig, refreshToken: string): GetJson {
  const oauth = new OAuth2Client({
    clientId: config.clientId,
    ...(config.clientSecret ? { clientSecret: config.clientSecret } : {}),
    transporterOptions: { timeout: TIMEOUT_MS },
  });
  oauth.setCredentials({ refresh_token: refreshToken });
  return async (url) => (await oauth.request({ url })).data;
}

/** Reduces a failed request to a code, so that no response data travels further. */
export function toApiError(error: unknown): GmailApiError {
  if (error instanceof GmailApiError) return error;
  const response = (error as { response?: { status?: number; data?: { error?: unknown } } }).response;
  const status = response?.status;
  const detail = response?.data?.error;
  if (detail === 'invalid_grant' || status === 401) return new GmailApiError('auth');
  if (status === 404) return new GmailApiError('not_found');
  if (status === 429 || (status === 403 && /rateLimitExceeded/i.test(JSON.stringify(detail)))) {
    return new GmailApiError('rate_limited');
  }
  if (status === undefined || status >= 500) return new GmailApiError('unavailable');
  return new GmailApiError('rejected');
}

export function createGmailClient(
  get: GetJson,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => number = Date.now,
): GmailClient {
  let spentUntil = 0;

  async function call<T>(schema: z.ZodType<T>, cost: number, url: string): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      spentUntil = Math.max(spentUntil, now()) + cost * MS_PER_UNIT;
      const wait = spentUntil - now() - BURST_MS;
      if (wait > 0) await sleep(wait);
      try {
        const parsed = schema.safeParse(await get(url));
        if (!parsed.success) throw new GmailApiError('rejected');
        return parsed.data;
      } catch (error) {
        const failure = toApiError(error);
        const temporary = failure.code === 'rate_limited' || failure.code === 'unavailable';
        if (!temporary || attempt >= ATTEMPTS) throw failure;
        await sleep(1000 * 2 ** (attempt - 1) + Math.random() * 1000);
      }
    }
  }

  const url = (path: string, params: [string, string | undefined][] = []): string => {
    const query = new URLSearchParams(params.filter((p): p is [string, string] => p[1] !== undefined));
    return `${BASE}/${path}?${query.toString()}`;
  };

  return {
    fullMessage(messageId) {
      return call(fullSchema, COST.get, url(`messages/${encodeURIComponent(messageId)}`, [['format', 'full']]));
    },
    async hasSentTo(address) {
      // Anything unusual is not placed in a search query.
      if (!/^[\w.+-]+@[\w.-]+$/.test(address)) return false;
      const found = await call(
        searchSchema,
        COST.list,
        url('messages', [
          ['q', `in:sent to:${address}`],
          ['maxResults', '1'],
        ]),
      );
      return found.messages.length > 0;
    },
    async currentHistoryId() {
      return (await call(profileSchema, COST.profile, url('profile'))).historyId;
    },
    async listMessageIds(afterMs, pageToken) {
      const page = await call(
        listSchema,
        COST.list,
        url('messages', [
          ['q', `after:${String(Math.floor(afterMs / 1000))}`],
          ['maxResults', '500'],
          ['pageToken', pageToken],
        ]),
      );
      return { ids: page.messages.map((m) => m.id), nextPageToken: page.nextPageToken };
    },
    history(startHistoryId, pageToken) {
      return call(
        historySchema,
        COST.history,
        url('history', [
          ['startHistoryId', startHistoryId],
          ['maxResults', '500'],
          ['pageToken', pageToken],
        ]),
      );
    },
    metadata(messageId) {
      return call(
        messageSchema,
        COST.get,
        url(`messages/${encodeURIComponent(messageId)}`, [
          ['format', 'metadata'],
          ['metadataHeaders', 'From'],
          ['metadataHeaders', 'Subject'],
        ]),
      );
    },
  };
}
