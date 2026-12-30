export const channels = {
  appVersion: 'app:version',
  gmailStatus: 'gmail:status',
  gmailConnect: 'gmail:connect',
  gmailDisconnect: 'gmail:disconnect',
  syncStatus: 'sync:status',
  syncNow: 'sync:now',
  classifyStatus: 'classify:status',
  classifyModel: 'classify:model',
  itemsList: 'items:list',
  itemDetail: 'items:detail',
  itemAct: 'items:act',
  itemShow: 'items:show',
  rulesList: 'rules:list',
  ruleSet: 'rules:set',
  ruleRemove: 'rules:remove',
  rulesReset: 'rules:reset',
  settingsGet: 'settings:get',
  settingsSave: 'settings:save',
  dataDelete: 'data:delete',
  backupSave: 'backup:save',
  backupRestore: 'backup:restore',
  labelNext: 'label:next',
  labelSave: 'label:save',
  labelResults: 'label:results',
  /** Web demo only: puts the sample mail back. */
  demoReset: 'demo:reset',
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

export interface Item {
  id: string;
  sender: string;
  senderName: string | null;
  subject: string;
  receivedAt: number;
  level: Level;
  userLevel: LabelLevel | null;
  confidence: 'low' | 'medium' | 'high';
  rationale: string;
  evidence: string | null;
  dueDate: string | null;
  dueBasis: 'explicit' | 'inferred' | 'none';
  deliverable: string | null;
  prepSummary: string | null;
  prepExcerpt: string | null;
  nextStep: string | null;
  handledAt: number | null;
  snoozedUntil: number | null;
}

export interface ItemDetail {
  item: Item;
  url: string;
  events: { time: number; type: string; reason: string | null }[];
}

export type ItemAction =
  | {
      type:
        | 'useful'
        | 'wrong'
        | 'more_important'
        | 'less_important'
        | 'sender_important'
        | 'sender_low'
        | 'sender_critical'
        | 'not_a_task'
        | 'handled'
        | 'reopen';
    }
  | { type: 'snooze'; until: number };

export type RuleEffect = 'at_least_high' | 'at_most_low' | 'always_critical';

export interface SenderRule {
  id: number;
  sender: string;
  effect: RuleEffect;
  createdAt: number;
  affected: number;
}

export interface Proposal {
  sender: string;
  effect: RuleEffect;
  count: number;
}

export interface Preferences {
  alertCritical: boolean;
  alertHigh: boolean;
  quietStart: string;
  quietEnd: string;
  criticalBreaksQuiet: boolean;
  timeZone: string;
  digestTime: string;
  snippetLength: number;
  historyDays: number;
  retentionDays: number;
  startAtLogin: boolean;
}

export interface SettingsView {
  values: Preferences;
  installed: boolean;
  alertsFailed: boolean;
  tomorrow: number;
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
  itemsList: () => Promise<Item[]>;
  itemDetail: (id: string) => Promise<ItemDetail | undefined>;
  itemAct: (id: string, action: ItemAction) => Promise<void>;
  /** Called when the user clicks a desktop alert. Returns a function that stops listening. */
  onShowItem: (listener: (id: string) => void) => () => void;
  rulesList: () => Promise<{ rules: SenderRule[]; proposals: Proposal[] }>;
  ruleSet: (sender: string, effect: RuleEffect) => Promise<void>;
  ruleRemove: (id: number) => Promise<void>;
  rulesReset: () => Promise<void>;
  settingsGet: () => Promise<SettingsView>;
  settingsSave: (values: Preferences) => Promise<boolean>;
  dataDelete: () => Promise<void>;
  /** Both return a message for the user, or nothing if cancelled. */
  backupSave: () => Promise<string>;
  backupRestore: () => Promise<string>;
  labelNext: () => Promise<LabelCandidate>;
  labelSave: (messageId: string, level: LabelLevel) => Promise<void>;
  labelResults: () => Promise<EvaluationResult[]>;
}
