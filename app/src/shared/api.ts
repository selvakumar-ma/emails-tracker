export const channels = {
  appVersion: 'app:version',
  gmailStatus: 'gmail:status',
  gmailConnect: 'gmail:connect',
  gmailDisconnect: 'gmail:disconnect',
  syncStatus: 'sync:status',
  syncNow: 'sync:now',
  classifyStatus: 'classify:status',
  classifyModel: 'classify:model',
  classifyRanked: 'classify:ranked',
  labelNext: 'label:next',
  labelSave: 'label:save',
  labelResults: 'label:results',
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

export type Level = 'critical' | 'high' | 'normal' | 'low' | 'uncertain';
export type LabelLevel = Exclude<Level, 'uncertain'>;
export type ClassifyProblem = 'ollama_unreachable' | 'no_model' | 'model_failed' | 'mail_unavailable';

export interface ClassifyStatus {
  running: boolean;
  waiting: number;
  model?: string;
  models: string[];
  problem?: ClassifyProblem;
  exposed: boolean;
}

export interface RankedMessage {
  id: string;
  sender: string;
  subject: string;
  level: Level;
  rationale: string;
  dueDate: string | null;
  deliverable: string | null;
  nextStep: string | null;
}

export interface LabelCandidate {
  labelled: number;
  message?: { id: string; sender: string; subject: string; receivedAt: number };
}

export interface EvaluationResult {
  model: string;
  prompt: string;
  count: number;
  correct: number;
  criticalFalseAlarms: number;
  levels: { level: LabelLevel; precision: number | null; recall: number | null }[];
}

export interface AssistantApi {
  appVersion: () => Promise<string>;
  gmailStatus: () => Promise<GmailStatus>;
  gmailConnect: () => Promise<ActionResult>;
  gmailDisconnect: () => Promise<ActionResult>;
  syncStatus: () => Promise<SyncStatus>;
  syncNow: () => Promise<void>;
  classifyStatus: () => Promise<ClassifyStatus>;
  classifyModel: (name: string) => Promise<void>;
  classifyRanked: () => Promise<RankedMessage[]>;
  labelNext: () => Promise<LabelCandidate>;
  labelSave: (messageId: string, level: LabelLevel) => Promise<void>;
  labelResults: () => Promise<EvaluationResult[]>;
}
