export type GmailErrorCode = 'denied' | 'timeout' | 'no_refresh_token' | 'invalid_grant' | 'unavailable';

export class GmailError extends Error {
  /** `reason` names the failed step and Google's error, for the log. It never holds response data. */
  constructor(
    readonly code: GmailErrorCode,
    readonly reason?: string,
  ) {
    super(code);
    this.name = 'GmailError';
  }
}

/** Keeps only Google's short error name, or the HTTP status, from a failed request. */
export function failureReason(step: 'token' | 'profile', error: unknown): string {
  const failure = error as { code?: unknown; response?: { status?: unknown; data?: { error?: unknown } } };
  const name = failure.response?.data?.error;
  if (typeof name === 'string') return `${step}.${name}`;
  const status = failure.response?.status;
  if (typeof status === 'number') return `${step}.http_${String(status)}`;
  return typeof failure.code === 'string' ? `${step}.${failure.code}` : `${step}.unknown`;
}
