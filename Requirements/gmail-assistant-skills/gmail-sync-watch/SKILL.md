---
name: gmail-sync-watch
description: Detect new and changed Gmail messages for one connected mailbox by checking history.list every 60 seconds, with a full scan when the history ID has expired (HTTP 404). Use this whenever the user asks why new mail is late or missing, or how a laptop that sleeps catches up on mail.
---

# Gmail sync and watch

## As built (30 December 2026)

This section describes the app in `desktop/`, `frontend/` and `core/`. Where it differs from the text below, this section is correct; the rest is kept as the original requirement.

- **No `users.watch` and no Pub/Sub** (DESIGN.md D1). Ignore the watch, renewal and Pub/Sub setup text below.
- The app calls `history.list` every 60 seconds, and at once on wake from sleep.
- First scan covers 7 days (setting: 0 to 30). An expired `historyId` (404) leads to a full scan back to the last successful sync, within the retention period.
- The checkpoint moves only after all changes are stored. Deleted mail is removed locally; spam, trash, drafts and chats are not kept.
- Calls are paced to 5,000 quota units a minute, with up to five tries. After a failed sync the wait doubles, up to 15 minutes.
- Under 1 GB of free disk the app shows a warning. It does not pause sync.
- Code: `desktop/src/main/sync/`.

## Purpose
Keep the local message store in step with the mailbox within about a minute when the laptop is awake, and recover fully after sleep, offline periods, or Google outages — without duplicate alerts.

## Mechanism (verified against Google's current docs)
- `users.watch` publishes change notifications to a Pub/Sub topic. The notification carries only `emailAddress` and `historyId`. It does not contain the message.
- A watch expires. Google requires a re-call at least every 7 days and recommends once a day. Store the returned `expiration` and renew at about 24 hours or when less than 2 days remain.
- Pub/Sub delivery can be push (HTTPS endpoint) or pull (the app polls). For a laptop with no public address, use a **pull** subscription. The app reads it when running.
- Always call `history.list` with the last stored `historyId` to find what changed. Use `messages.get` only for IDs in the history result.
- If `history.list` returns 404, the stored `historyId` is outside the retained range. Run a full sync for the recent window (see below) and store the new `historyId`.

## Quota awareness (per Google's quota page)
- `history.list`: 2 units. `messages.list`: 5 units. `getProfile`: 1 unit. `watch`: 100 units.
- `messages.get`: 20 units with `format=metadata` or `minimal`; 60 units with `full`, `raw`, or `html`.
- Per-user limit is 6,000 units per minute per project. Use `format=metadata` for headers and always request only the fields needed.
- Handle `429` and `403` user-rate-limit responses with exponential backoff and jitter.

## Procedure
1. **First run:** call `watch`, call `getProfile` to get the current `historyId`, then full-sync the configured history window (default 7 days, pending user decision). Store the current `historyId` as the checkpoint.
2. **Notification received** (pull message or the app wakes): call `history.list` from the checkpoint, collect `messagesAdded` and `labelsChanged` IDs, fetch metadata only for those IDs, then pass each to classification.
3. **Commit checkpoint** only after all changes from that page are stored. If the process dies mid-way, the next run re-reads the same range. Idempotency protects against duplicates.
4. **Reconciliation timer:** every 15 minutes while the app runs, and once on each wake or network return, run `history.list` from the checkpoint even without a notification. This is the safety net for lost Pub/Sub messages.
5. **Watch renewal:** on each start and at least daily, call `watch` again. If it fails, show "Gmail watch renewal failed" in the status panel and continue on reconciliation alone.

## Idempotency rules
- Key every message by Gmail message ID. Use a unique constraint; an insert conflict means "already processed", not an error.
- Key alerts by `(message_id, alert_type)`. A repeated event must not produce a second alert.
- Never advance the checkpoint on a partial failure.

## Pub/Sub setup the user must do once
- Create a Pub/Sub topic in the same Google Cloud project as the OAuth client.
- Grant `gmail-api-push@system.gserviceaccount.com` the Pub/Sub Publisher role on the topic.
- Create a pull subscription with a sensible retention period. Verify the default retention in the console before relying on it.
- Keep Pub/Sub cost and quota in view; it is small for one mailbox.

## Edge cases
- Mail that arrives while the laptop is off is picked up by the first reconciliation after start, not by the notification.
- Gmail labels changed by the user (for example moved out of Inbox) can be part of history. Treat them as updates, not as new mail, so they do not re-alert.
- Messages deleted in Gmail: remove or mark them in the local store; never send or change anything in Gmail.

## Acceptance checks
- Killing the process mid-sync and restarting produces no duplicate records or alerts.
- Simulated expired `historyId` (404) leads to a full sync and no data loss.
- Watch renewal is visible in the status panel with its next expiry time.
