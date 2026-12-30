---
name: gmail-oauth-connection
description: Connect, check, and disconnect one personal Gmail account through Google OAuth for the personal office assistant. Use this whenever the user sets up Gmail, asks why mail is not arriving, hits an invalid_grant or token-expiry error, wants to change Gmail scopes, or wants to remove their account. Also use it when deciding between Google OAuth app types (Personal, Testing, Production) because the choice changes whether the connection keeps working.
---

# Gmail OAuth connection

## As built (30 December 2026)

This section describes the app in `desktop/`, `frontend/` and `core/`. Where it differs from the text below, this section is correct; the rest is kept as the original requirement.

- Scope is `gmail.readonly` only. Sign-in uses the system browser, PKCE (S256), `state` and a `127.0.0.1` port that closes after use. `prompt=consent` is sent on every connect.
- The client ID and secret come from `oauth.env` in the app's data folder, or from `desktop/.env` in development.
- The user confirms the address before it is saved. A second account is refused until the first is disconnected.
- Access is checked at start and every hour, with three tries. `invalid_grant` gives `needs_reauth`.
- Disconnect revokes the token, and retries later if offline. There is no `users.stop`, because no watch is used.
- Code: `desktop/src/main/gmail/`.

Not built: showing the scope difference after `scope_mismatch`.

## Purpose
Give the assistant read-only access to exactly one personal Gmail mailbox, without ever seeing the user's Google password, and keep that access alive for months without silent expiry.

## Non-negotiable rules
- Request the narrowest scope that supports the approved features. For MVP that is `gmail.readonly` if message bodies are needed for classification, or `gmail.metadata` if only headers and snippets are used. Both are Google "restricted" scopes. Record the choice and why in the settings screen.
- Never request send, modify, compose, delete, or settings scopes in the MVP.
- Store refresh tokens encrypted with the OS key store (see `storage-security-audit`). Never write them to logs, the database in plain text, or the UI.
- Only one Google account may be connected. If a second account tries to connect, refuse with a clear message.

## App type decision (must be made before the first real connection)
Google's publishing mode decides whether the connection survives:

| Option | Suitable? | Why |
|---|---|---|
| External + Testing | No, for background use | Refresh tokens for sensitive or restricted scopes expire after 7 days. The assistant would ask the user to reconnect every week. |
| External + In production | Possible, but unverified | Restricted scopes trigger the unverified-app screen and a 100-user lifetime cap. Verification or a security assessment may be needed if data leaves the laptop. |
| Personal (desktop client) | Recommended for one user | Created by the owner's own account. No verification, no 7-day expiry, no user cap, no unverified screen. The choice is permanent: a Personal project cannot later become External. Only the creating Google account can sign in. |

Google's documentation says Personal mode is a one-time choice made on the Personal-mode onboarding page, which creates the project and a Desktop OAuth client together. Confirm this in the Cloud console during setup.

## Flow
1. Use the system browser (not an embedded webview) with the OAuth authorization-code flow and PKCE. Use a loopback redirect (`http://127.0.0.1:<random-port>`) for a desktop app.
2. Request `access_type=offline` so a refresh token is issued. Store it encrypted.
3. Request `prompt=consent` only on first connection or when scopes change.
4. After consent, call `users.getProfile` to confirm the email address and show it to the user for confirmation ("Connect ____@gmail.com?").
5. Save the account record with: email, granted scopes, token issued time, last successful refresh, connection status.
6. Trigger the first full sync (see `gmail-sync-watch`).

## Status states the UI must show
- `connected` — tokens valid, last sync time shown.
- `needs_reauth` — refresh failed with `invalid_grant`, or the user revoked access in their Google account settings. Stop all sync, keep existing data, show a "Reconnect" button.
- `scope_mismatch` — granted scopes differ from required scopes after an app update.
- `disconnected` — the user removed the account.

## Disconnect and delete
1. Call Google's token revocation endpoint with the refresh token. If offline, mark for revocation on next start.
2. Stop the Gmail watch (`users.stop`) if one exists.
3. Delete local tokens and, after confirmation, the message and classification data (see retention rules in `storage-security-audit`).
4. Keep the audit log entry that records the disconnect, without email content.

## Failure handling
- Refresh fails with a transient network error: retry with exponential backoff, do not change status.
- `invalid_grant`: move to `needs_reauth` immediately; do not loop.
- Scope or client changes in the Cloud console: force reauth and show the difference.

## Open questions to ask the user
- Is the Google account a personal @gmail.com (Personal mode works) or a Google Workspace account (org admin controls can block restricted scopes)?
- Is the user willing to create a Google Cloud project and do the one-time setup?
