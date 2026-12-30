---
name: storage-security-audit
description: Store the assistant's data in an encrypted local SQLite database, protect OAuth tokens with the operating system key store, set retention and deletion rules, and keep an audit trail of processing and notification decisions without storing email bodies. Use this whenever the user asks where data lives, wants to change retention, asks to delete everything, worries about privacy or backups, or when designing schema, migrations, logs, or the audit trail.
---

# Storage, security, and audit

## As built (30 December 2026)

This section describes the app in `desktop/`, `frontend/` and `core/`. Where it differs from the text below, this section is correct; the rest is kept as the original requirement.

- SQLite encrypted with `better-sqlite3-multiple-ciphers`. The database key and the Gmail token are protected with Electron `safeStorage`.
- Numbered migrations. The audit table refuses updates. Logs hold IDs and codes only, in a file rotated at 1 MB.
- Retention: mail data 90 days (setting: 1 to 365), audit 1 year, rules and feedback until removed.
- **Backup is rules and settings only**, as an unencrypted JSON file (DESIGN.md D9). There is no database or key export. A restore is applied only if the whole file is valid, and its retention period applies at once.
- The interface is served from the app's own `app://` address. It is sandboxed with a strict CSP, and every IPC call checks the sender and validates input.
- The installed app has DevTools off, hardened Electron fuses, and refuses remote-debugging and inspect switches written with `--`, `-` or `/`.
- Delete all data revokes the token, removes the database, key and tokens, and records it in the log.
- Security validations are in `security-reports/`.

## Purpose
Keep one person's mail-derived data on their own computer, encrypted at rest, minimal in content, and fully deletable. Record enough to explain every decision, but not enough to reconstruct email text.

## Where data lives
- One encrypted SQLite database file in the user's application-data folder.
- OAuth refresh tokens and the database key are stored through the OS key store (Electron `safeStorage` or the platform keychain). Never in the database, in plain files, in logs, or in environment variables.
- Logs and crash reports go to a local folder with a size limit. They contain IDs and codes, not subjects, senders, snippets, or bodies.

## Encryption
- Use an encrypted SQLite build (for example `better-sqlite3-multiple-ciphers`) with a random database key generated on first run and wrapped by the OS key store.
- Encrypt the full database, not just selected columns.
- Back up by copying the encrypted file; a backup is useless without the OS-key-store entry, which the user should be told in the settings screen.

## Minimal data rule
Store only:
- Gmail message ID, thread ID, label IDs, sender address and display name, subject, timestamps, a short snippet (length capped), and any extracted due date and deliverable type.
- Classification outputs and feedback.
- Alert and digest records with status.
- Checkpoints: `historyId`, watch expiration, last successful sync.

Do not store: full bodies, attachment contents, raw MIME, or the model's full prompt/response. If the user enables body-based classification, bodies are processed in memory and discarded after classification; keep only the rationale and evidence span (capped at 200 characters).

## Retention
- Default: keep classifications and metadata for 90 days, feedback and preferences until removed, and audit events for 1 year.
- User-configurable in settings. A shorter setting deletes older rows in a nightly job.
- "Delete all data" removes the database, the key entry, and tokens, after revoking the Google token (see `gmail-oauth-connection`).

## Audit trail
Each row: time, actor (`system` or `user`), event type, message ID (if any), decision and reason code, model version, rule version. Examples: `alert_suppressed:quiet_hours`, `classification_changed:rule_removed`, `watch_renewed`, `reauth_required`.

The audit trail must never be disabled by any setting, and must not record subjects, bodies, or addresses in plain text. Use message IDs only.

## Schema outline
- `accounts(id, email, scopes, status, token_ref, created_at)`
- `sync_state(account_id, history_id, watch_expires_at, last_sync_at)`
- `messages(id, account_id, gmail_message_id UNIQUE, thread_id, sender, subject, snippet, received_at, label_ids_json)`
- `classifications(id, message_id, level, confidence, rationale, due_date, due_basis, model_version, prompt_version, created_at)`
- `preparation_items(id, message_id, deliverable_type, summary, excerpt, next_step, user_confirmed, created_at)`
- `alerts(id, message_id, alert_type, dedupe_key UNIQUE, channel, status, created_at)`
- `feedback(id, message_id, type, previous_level, note, created_at)`
- `rules(id, scope, sender_or_pattern, effect, source, created_at, active)`
- `audit_events(id, time, actor, event_type, message_id, reason, model_version)`
- `settings(key, value_json)`

Use numbered migrations from day one.

## Failure handling
- Database write fails: stop processing and show "storage error" rather than dropping events.
- Key store unavailable (common on Linux without a keyring): refuse to start and explain how to unlock; do not fall back to an unencrypted file.
- Disk nearly full: pause sync and show a warning.

## Acceptance checks
- Opening the database file without the key fails.
- A full-text search of logs for a known email subject returns nothing.
- Deleting all data leaves no readable token, no database file, and an audit line recording the deletion.
