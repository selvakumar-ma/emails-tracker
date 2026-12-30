---
name: notifications-digest
description: Decide when and how the personal email assistant sends desktop alerts, in-app notifications, and the daily digest, including quiet hours, snooze, grouping, and privacy-safe alert text. Use this whenever the user asks why an alert did or did not appear, wants to change alert thresholds or quiet hours, asks about duplicate or noisy notifications, or wants to know what content an alert shows.
---

# Notifications and digest

## As built (30 December 2026)

This section describes the app in `desktop/`, `frontend/` and `core/`. Where it differs from the text below, this section is correct; the rest is kept as the original requirement.

- Only Critical and High alert, each with its own switch. Quiet hours are 22:00 to 07:00 **every day** (no workday setting); Critical breaks them only if enabled.
- Alerts show level, sender and subject. Snippet length is 0 by default.
- More than three alerts within five minutes become one grouped alert. A failed alert is tried at most three times. Mail older than 24 hours, or present before alerts first started, is not announced.
- Clicking an alert opens the message in the app, beside the mail list.
- The daily digest is one Windows notification with Critical, High and To check counts, from 08:00 and outside quiet hours. The Today screen is the in-app summary.
- Code: `desktop/src/main/alerts/`.

Not built: a separate digest screen with the sections listed below, and "Open in Gmail" on the notification itself.

## Purpose
Alert the user to the right email at the right time, without noise and without exposing email content on a screen others can see.

## Channels
- **In-app feed and notification center** — always on.
- **Desktop notification** — from the companion app that starts at login. Delivered only when the policy below allows.
- **Daily digest** — shown in the app; an email digest is out of scope for the MVP.

A browser-only app cannot notify while the browser is closed. State this limitation in the settings screen if the user chooses browser-only.

## Policy (evaluated in code, in this order)
1. If the item's level is Low or Uncertain, no desktop alert. Uncertain items appear in review only.
2. If the user has snoozed the item or its thread, no alert until the snooze ends.
3. If the item was already alerted (dedupe key `message_id + alert_type`), no alert.
4. If the time is inside quiet hours on a configured workday, hold the alert. Critical alerts may break quiet hours only if the user has explicitly enabled that setting. Default is off.
5. Level-to-alert mapping: Critical → immediate desktop alert; High → desktop alert if enabled; Normal → feed only.
6. Group alerts: if more than three alerts arrive within five minutes, show one grouped notification with a count and a link to the feed.

## Alert content (privacy default)
- Show: level, sender display name, subject, and a brief snippet limited to the configured length (default 0 characters, meaning subject only, unless the user opts in to a snippet).
- Never show the full body, attachment names, or extracted account numbers in a notification.
- The notification opens the assistant item and offers "Open in Gmail" that links to the original message.

## Actions
- Snooze (1 hour, until tomorrow morning, custom).
- Mark handled — removes the item from the queue and records the action.
- Correct — opens the feedback controls (`feedback-preferences`).
- No "send", "reply", or "archive" action in the MVP.

## Digest
- Built once per day at the user's chosen time (default 08:00 local). Also available on demand.
- Sections in this order: Critical, High, preparation requests, Normal count, Low count, Uncertain count, processing status.
- Each item gives sender, subject, level, and a link. Keep it to 25 items; the rest link to the feed.

## Reliability
- Notifications are written to the notification table before display, with status `pending`, `shown`, `failed`. Retry failed ones at most three times.
- If the desktop notification API fails (for example, the OS blocks notifications), show an in-app banner and record the failure in the status panel.
- After sleep or a missed day, the digest is generated once for the current day; no backlog of alerts is replayed.

## Acceptance checks
- Replaying the same Pub/Sub event does not create a second alert.
- Quiet hours suppress High and Normal alerts; Critical honours the explicit setting.
- No notification text contains a message body.
