# Personal Gmail Office Assistant — Tech stack and local database

Status: recommendation for review. Versions were checked against npm and Google's current docs on 29 Dec 2026 and must be pinned at build time.

## 1. Recommendation: fully local, single-user

Because the requirements say one person, one mailbox, and a laptop that should alert on startup, the recommended design is one desktop application that runs on the user's computer. The web-app, FastAPI, Redis, Celery, and Postgres pieces in the v0.2 draft are not needed for one user and would add hosting and data-exposure risk.

| Layer | Choice | Reason |
|---|---|---|
| Desktop shell | **Electron 45** (tray app, starts at login) | Native notifications, login item, OS key store (`safeStorage`) on Windows, macOS and Linux. Tauri is a valid alternative but its Node-native ecosystem is thinner for SQLite and Gmail libraries. |
| Language | **TypeScript** end to end | One language for UI, background jobs, and data types. |
| UI | **React + Vite**, responsive CSS | Simple dashboard, feed, and settings. Works in the desktop window and on a phone browser if the user later wants that (served only on the local network, if at all). |
| Gmail | **`@googleapis/gmail`** with **`google-auth-library`** | Official client libraries; OAuth with PKCE via system browser and loopback redirect. |
| Push | **Cloud Pub/Sub pull subscription** | Works without a public web address. Events wait in Pub/Sub while the laptop sleeps; reconciliation catches up. |
| Local database | **SQLite via `better-sqlite3-multiple-ciphers`** (encrypted at rest) | Single file, synchronous API, encrypted with a key held in the OS key store. Details below. |
| Background work | In-process scheduler and worker thread in Electron main process | No Redis or Celery needed for one user. |
| Validation | **zod** (schemas for model output, API payloads, settings) | Same schema validates model JSON and config. |
| Classification | **Ollama** running a local instruction model, schema-constrained JSON output (`ollama` npm client) | Keeps email text on the laptop. Provider interface allows a cloud model later. |
| Notifications | Electron `Notification` API | Native toast on Windows, notification centre on macOS, libnotify on Linux. |
| Packaging | **electron-builder** | Installers for Windows, macOS, Linux. |
| Testing | **Vitest** (unit), **Playwright** (UI), recorded fixtures for Gmail responses | Fast checks for sync idempotency and classification rules. |
| Logging | Structured JSON logs with a redaction layer | Blocks subjects and bodies from logs. |

### Alternative (if the user wants Python)
Python 3 with FastAPI running locally on 127.0.0.1, SQLCipher through `sqlcipher3`, `google-api-python-client`, the Ollama Python client, and a Tauri shell for the tray and notifications. This works but splits the code across two languages and two runtimes, so only choose it if the user already prefers Python.

## 2. Local database design

- **Engine:** SQLite, one file, in the user's application-data folder.
- **Encryption:** `better-sqlite3-multiple-ciphers` with a random 256-bit database key created on first run and stored through `safeStorage` (Windows DPAPI, macOS Keychain, Linux Secret Service or a warning if only a basic store is available). Do not put the key in a plain file.
- **Mode:** WAL journal, foreign keys on, numbered migrations.
- **Backups:** the user copies the encrypted file; the key must be exported separately through the settings screen.

Core tables (full outline in `storage-security-audit`):
`accounts`, `sync_state`, `messages`, `classifications`, `preparation_items`, `alerts`, `feedback`, `rules`, `audit_events`, `settings`.

Retention defaults: classifications and metadata 90 days; audit events 1 year; feedback and rules until removed.

## 3. Google setup (one-time, needed before real use)

1. Create a Google Cloud project using Google's **Personal mode** onboarding. It is one-time and cannot be changed to External later, which is what you want for a single-user app. Only the Google account that creates it can authorize it.
2. Create a Desktop OAuth client. Use the `gmail.readonly` scope if bodies will be classified; `gmail.metadata` if headers and snippets are enough.
3. Enable the Gmail API and Pub/Sub API. Create a topic and a pull subscription. Grant `gmail-api-push@system.gserviceaccount.com` the Publisher role on the topic.
4. Do **not** leave the app in External + Testing for long-term use: refresh tokens for restricted scopes expire after 7 days.

## 4. Privacy and compliance points to decide

- **Restricted scopes:** Google classifies `gmail.readonly` and `gmail.metadata` as restricted. Google's policy requires a security assessment for apps that store or transmit restricted-scope data on servers. A fully local app that never sends mail data to a server should avoid that trigger. Sending email text to a cloud AI API may count as transmission; forum answers on this are unresolved, so confirm with Google before choosing a cloud model.
- **Personal mode** removes the verification, 7-day expiry and user cap for the owner's own account, but whether it also exempts a later cloud AI call is not confirmed by the docs reviewed. Keep the local model as the default.

## 5. Gmail quota budget (per Google's quota page)

- `history.list` 2 units, `messages.list` 5, `getProfile` 1, `watch` 100 units.
- `messages.get` 20 units for `metadata`/`minimal`, 60 for `full`.
- Per-user limit 6,000 units per minute.
- For one mailbox with normal traffic, daily reconciliation every 15 minutes uses far less than these limits. Use `metadata` format wherever possible.

## 6. Local AI model

- Run through Ollama on the user's machine. Requirements depend on the laptop: a 7–14B quantised instruction model needs roughly 8–16 GB of RAM. Measure on the evaluation set before choosing.
- Use schema-constrained output (Ollama `format` with a JSON schema) and validate the result with zod.
- Pin model name and version in the audit log for every classification.

## 7. Decisions needed from you before building

1. **Operating system:** Windows, macOS, or Linux (Electron covers all three; Linux secret storage varies by desktop).
2. **Hosting:** fully local (recommended here) or private cloud (changes the stack and the privacy review).
3. **Body processing:** may the assistant read email bodies locally for classification? (Needs `gmail.readonly`.)
4. **Cloud AI:** acceptable only if you accept the restricted-scope review question above; otherwise local only.
5. **History window:** new mail only, 7 days, or 30 days for the first scan.
6. **Alerts:** Critical alone, or Critical and High, and your quiet hours and timezone.
7. **Google project:** are you willing to create a Google Cloud project and complete the one-time Pub/Sub setup?

## 8. Module skill index

| Folder | Module |
|---|---|
| `gmail-oauth-connection` | Connect, status, disconnect, app-type choice |
| `gmail-sync-watch` | Pub/Sub watch, history sync, reconciliation, idempotency |
| `message-classification` | Levels, model contract, injection defence, evaluation |
| `preparation-detection` | Deliverable detection, due dates, cited excerpts |
| `notifications-digest` | Alert policy, quiet hours, digest, privacy-safe text |
| `feedback-preferences` | Corrections, learned rules, removal |
| `storage-security-audit` | Encrypted SQLite, key handling, retention, audit trail |
| `review-ui-companion` | Screens, tray companion, plain-language explanations |
