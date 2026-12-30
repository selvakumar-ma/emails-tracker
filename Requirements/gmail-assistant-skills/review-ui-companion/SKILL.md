---
name: review-ui-companion
description: Build and maintain the assistant's user interface — the overview dashboard, message detail with rationale and correction controls, the preparation queue, settings for Gmail, thresholds, quiet hours, retention, and account removal, and the startup companion that shows the daily summary. Use this whenever the user asks what a screen should show, how the desktop companion starts at login, how the UI explains a classification, or how the layout should adapt to mobile.
---

# Review UI and companion

## As built (30 December 2026)

This section describes the app in `desktop/`, `frontend/` and `core/`. Where it differs from the text below, this section is correct; the rest is kept as the original requirement.

- Screens: **Today**, **Mail**, **Preparation** and **Settings**, in a sidebar with urgent and preparation counts and always-visible Gmail status.
- Today has a priority bar showing open mail by level; clicking a level opens Mail filtered to it.
- A message opens in a reading pane beside the list on wide windows, and replaces the list on narrow ones.
- Rows have quick actions: mark handled (with Undo) and snooze 1 hour. Mail has search, level chips, date and deliverable filters, and grouping by day.
- Keys: `j` and `k` next and previous, `/` search, `Esc` close, `+` and `-` importance, `h` handled, `s` snooze.
- Light and dark themes follow Windows. Fonts are the system's Bahnschrift and Segoe UI. No UI library and no remote assets.
- Level colours always carry a text label. Layout works down to 360 px. Email text is rendered as text only.
- The tray app keeps running when the window is closed; start at sign-in is a setting.
- Code: `frontend/src/`.

Not built: a phone browser version, priority thresholds, workday settings and watch expiry (no watch is used).

## Purpose
Let the user understand, act on, and correct the assistant's decisions in a few seconds, on a laptop and on a phone browser.

## Screens
1. **Overview** — counts for Critical, High, preparation requests, Uncertain items, and processing status (last sync, watch renewal, notification health). Top of the page is whatever needs attention now.
2. **Feed** — filterable by level, sender, date, and deliverable type. Each row: level badge, sender, subject, received time, one-line rationale.
3. **Message detail** — level, confidence, rationale, cited evidence span, due date with explicit or inferred label, the "Open in Gmail" link, and correction buttons (`useful`, `wrong`, `more important`, `less important`, `not a task`, `always important for this sender`).
4. **Preparation queue** — each item with deliverable type, due date, summary, cited excerpt, next step, and "not a task".
5. **Digest** — the daily summary described in `notifications-digest`.
6. **Settings** — Gmail connection status and reconnect; scope explanation; priority thresholds; per-level alert toggles; quiet hours and workdays; timezone; history window; retention; snippet length; delete all data.

## Companion
- A small Electron tray app that starts at login (`app.setLoginItemSettings({ openAtLogin: true })`), owns the background sync and notifications, and opens the UI window on demand.
- On Windows, native notifications need an AppUserModelID set at startup. Verify this on the target OS during the first build.
- On Linux, notification and secret-store behaviour depends on the desktop environment. Check the reported password store at startup and warn if it is a basic store.
- Use `safeStorage.encryptStringAsync` and `decryptStringAsync` for secrets. The synchronous variants are deprecated in current Electron and should not be used in new code.

## Explaining decisions in plain language
- Always show the rationale in one or two sentences, and the evidence excerpt beneath it.
- Show confidence as words (high, medium, low), never as a raw percentage.
- Do not describe the model's internal scores as facts. Say "the assistant ranked this High because..." and give the reason.

## Status and trust
- Always visible: Gmail connection state, last successful sync time, watch expiry date, notification health.
- A simple "Why am I seeing this?" link on every alert, leading to the classification record and audit events.

## Accessibility and layout
- Responsive layout works from a 360 px phone width to a wide desktop window.
- Level colours must also carry text labels; do not rely on colour alone.
- Keyboard shortcuts for correction and snooze on desktop.

## Build notes
- One TypeScript code base for the UI, shared types with the processing code, and typed IPC between the Electron main process and the renderer.
- No email content in browser storage or in URLs.

## Acceptance checks
- A new user can connect Gmail, set quiet hours, and see the first classified items without reading documentation.
- Every visible item links to its rationale and to the original message.
- Turning off the companion shows a clear notice that desktop alerts are paused.
