/** Numbered schema changes. Never edit a released entry; add a new one. */
export const migrations: readonly string[] = [
  `
  CREATE TABLE accounts (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    scopes TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('connected','needs_reauth','scope_mismatch','disconnected')),
    token_ref TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE sync_state (
    account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    history_id TEXT,
    last_sync_at INTEGER
  );
  CREATE TABLE messages (
    id INTEGER PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    gmail_message_id TEXT NOT NULL UNIQUE,
    thread_id TEXT NOT NULL,
    sender TEXT NOT NULL CHECK (length(sender) <= 320),
    sender_name TEXT CHECK (length(sender_name) <= 200),
    subject TEXT NOT NULL CHECK (length(subject) <= 500),
    snippet TEXT NOT NULL CHECK (length(snippet) <= 200),
    received_at INTEGER NOT NULL,
    label_ids_json TEXT NOT NULL
  );
  CREATE INDEX messages_received ON messages(received_at);
  CREATE TABLE classifications (
    id INTEGER PRIMARY KEY,
    message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    level TEXT NOT NULL CHECK (level IN ('critical','high','normal','low','uncertain')),
    confidence TEXT NOT NULL CHECK (confidence IN ('low','medium','high')),
    rationale TEXT NOT NULL CHECK (length(rationale) <= 280),
    evidence_span TEXT CHECK (length(evidence_span) <= 200),
    due_date TEXT,
    due_basis TEXT NOT NULL CHECK (due_basis IN ('explicit','inferred','none')),
    action_requested INTEGER NOT NULL CHECK (action_requested IN (0,1)),
    security_related INTEGER NOT NULL CHECK (security_related IN (0,1)),
    model_version TEXT NOT NULL,
    prompt_version TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX classifications_message ON classifications(message_id);
  CREATE TABLE preparation_items (
    id INTEGER PRIMARY KEY,
    message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    deliverable_type TEXT NOT NULL CHECK (deliverable_type IN ('document','spreadsheet','presentation','other')),
    summary TEXT NOT NULL CHECK (length(summary) <= 600),
    excerpt TEXT NOT NULL CHECK (length(excerpt) <= 200),
    next_step TEXT NOT NULL,
    user_confirmed INTEGER CHECK (user_confirmed IN (0,1)),
    created_at INTEGER NOT NULL
  );
  CREATE TABLE alerts (
    id INTEGER PRIMARY KEY,
    message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    alert_type TEXT NOT NULL,
    dedupe_key TEXT NOT NULL UNIQUE,
    channel TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending','shown','failed')),
    created_at INTEGER NOT NULL
  );
  -- Feedback and rules outlive the mail they came from, so they hold the Gmail id, not a foreign key.
  CREATE TABLE feedback (
    id INTEGER PRIMARY KEY,
    gmail_message_id TEXT NOT NULL,
    type TEXT NOT NULL,
    previous_level TEXT,
    note TEXT CHECK (length(note) <= 500),
    created_at INTEGER NOT NULL
  );
  CREATE TABLE rules (
    id INTEGER PRIMARY KEY,
    scope TEXT NOT NULL,
    sender_or_pattern TEXT NOT NULL CHECK (length(sender_or_pattern) <= 320),
    effect TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))
  );
  CREATE TABLE audit_events (
    id INTEGER PRIMARY KEY,
    time INTEGER NOT NULL,
    actor TEXT NOT NULL CHECK (actor IN ('system','user')),
    event_type TEXT NOT NULL,
    message_id TEXT,
    reason TEXT,
    model_version TEXT,
    rule_version TEXT
  );
  CREATE INDEX audit_time ON audit_events(time);
  CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_events
    BEGIN SELECT RAISE(ABORT, 'audit trail is append-only'); END;
  CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL);
  `,
  'ALTER TABLE accounts ADD COLUMN last_refresh_at INTEGER;',
  `
  ALTER TABLE messages ADD COLUMN user_level TEXT CHECK (user_level IN ('critical','high','normal','low'));
  ALTER TABLE messages ADD COLUMN handled_at INTEGER;
  ALTER TABLE messages ADD COLUMN snoozed_until INTEGER;
  ALTER TABLE alerts ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
  `,
];
