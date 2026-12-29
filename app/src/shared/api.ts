export const channels = {
  appVersion: 'app:version',
  gmailStatus: 'gmail:status',
  gmailConnect: 'gmail:connect',
  gmailDisconnect: 'gmail:disconnect',
  syncStatus: 'sync:status',
  syncNow: 'sync:now',
} as const;

export type ConnectionState = 'not_configured' | 'disconnected' | 'connected' | 'needs_reauth' | 'scope_mismatch';

export interface GmailStatus {
  state: ConnectionState;
  email?: string;
  lastCheckedAt?: number;
}

export type ActionResult =
  | 'ok'
  | 'cancelled'
  | 'busy'
  | 'not_configured'
  | 'other_account'
  | 'scope_denied'
  | 'denied'
  | 'timeout'
  | 'bad_client'
  | 'api_disabled'
  | 'failed';

export type SyncProblem = 'rate_limited' | 'unavailable' | 'failed';

export interface SyncStatus {
  running: boolean;
  messages: number;
  lastSyncAt?: number;
  problem?: SyncProblem;
  lowDisk: boolean;
}

export interface AssistantApi {
  appVersion: () => Promise<string>;
  gmailStatus: () => Promise<GmailStatus>;
  gmailConnect: () => Promise<ActionResult>;
  gmailDisconnect: () => Promise<ActionResult>;
  syncStatus: () => Promise<SyncStatus>;
  syncNow: () => Promise<void>;
}
