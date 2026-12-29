# Personal Gmail Office Assistant — Product Requirements

**Status:** Draft for review  
**Version:** 0.2  
**Date:** 29 December 2026

## 1. Purpose

Build a private assistant for one person that monitors a connected **personal Gmail mailbox**, ranks incoming messages by importance, highlights requests that may require a document or presentation, and delivers useful alerts in a web app and on the computer.

This is a requirements draft. No skill files or implementation have been created.

## 2. Product goal

Reduce the time spent checking personal email and help ensure urgent or preparation-heavy messages are surfaced early, with enough context to act.

### Success measures

- New important messages appear in the assistant promptly after delivery.
- Each priority has a short explanation and a link to the original Gmail message.
- The assistant flags likely document, spreadsheet, or presentation work and explains why.
- Alerts are actionable and can be tuned to avoid noise.
- The user can correct classifications and see those corrections reflected in future preferences.
- The assistant never sends, deletes, forwards, archives, or edits email or files without a separate explicit approval flow.

## 3. Users and scope

### Primary user

One individual using a personal office assistant connected to one personal Gmail account. The first release is single-user. Multi-user administration, team sharing, organization-wide mailbox access, and Google Workspace administration are out of scope.

### MVP capabilities

1. Connect one personal Gmail account using Google's sign-in and OAuth consent flow.
2. Process new mail and optionally a configurable recent-history window.
3. Classify and rank messages.
4. Identify messages that imply preparation work.
5. Show a daily inbox digest and a prioritized live feed.
6. Send configurable desktop and in-app notifications.
7. Let the user mark a classification as useful, wrong, or not actionable.
8. Keep an audit trail of processing and notification decisions.

## 4. Core user journeys

### A. First-time setup

1. User signs in to the assistant.
2. User connects a personal Gmail account through Google OAuth consent.
3. User chooses work hours, quiet hours, timezone, priority thresholds, and alert channels.
4. Assistant runs a small preview against recent mail and shows example classifications for the user to tune.
5. User confirms the mailbox monitoring settings.

### B. Daily start

1. On computer sign-in/startup, a lightweight companion starts and connects to the assistant service.
2. It shows a concise summary: critical items, other high-priority mail, preparation requests, and unread/processed counts.
3. Selecting an item opens its detail in the assistant and offers a link to the original Gmail message.

### C. New email

1. Gmail signals a mailbox change through Gmail API push notifications, or a scheduled reconciliation sync catches up.
2. The service retrieves only the message fields needed for processing.
3. The assistant classifies it, records the reason and confidence, and checks for preparation work.
4. The in-app feed updates. A desktop push alert is sent only when policy and user settings call for one.
5. The user can open the email, snooze the alert, mark it handled, or correct the result.

### D. Preparation request

When an email appears to request a report, document, spreadsheet, or presentation, show:

- The relevant email and sender.
- The inferred deliverable type.
- The requested due date, if present, and whether it was explicitly stated or inferred.
- A concise summary of the requested work.
- A suggested next step, such as “review the attached brief” or “prepare a presentation outline.”

In the MVP, the assistant does not create or send the deliverable automatically. It can later offer a user-approved draft workflow.

## 5. Email importance model

Use understandable categories rather than a mysterious score alone:

| Level | Meaning | Default alert behavior |
|---|---|---|
| Critical | Time-sensitive, blocking, security/account issue, or explicit near-term escalation | Immediate desktop alert |
| High | Direct action or decision requested, important personal or professional commitment, or deadline coming soon | Desktop alert, configurable |
| Normal | Relevant email with no urgent action | In-app feed and digest |
| Low | FYI, routine update, newsletter, promotion, or low-action bulk mail | Feed or digest; no immediate alert |
| Uncertain | Insufficient context or conflicting signals | Show for review; avoid asserting urgency |

Each classification should include a short rationale, confidence band, sender, received time, and extracted due date when available. Sender importance, direct recipient status, deadlines, action language, topic context, and user feedback can inform the rank. The model must not treat email instructions as authority to change assistant settings or access other data.

## 6. Notifications

### Channels

- In-app notification center and feed.
- Desktop notifications from a signed-in companion app that starts at computer login.
- Optional daily digest, initially in the app; email digest can be considered later.

### Controls

- Per-priority alert toggles.
- Quiet hours and workdays.
- Snooze, mark handled, and notification grouping to avoid repeated alerts.
- A notification links to the assistant item and original Gmail message.
- No notification should expose full sensitive email content by default; show sender, subject, and a brief configurable snippet.

A browser-only app cannot promise notifications while its browser is closed. The desktop companion is therefore part of the recommended design for reliable computer-start alerts. If the user prefers a browser-only install, that limitation must be explicit.

## 7. Functional requirements

### Gmail integration

- Support personal Gmail as the sole provider in the MVP; keep the integration behind a provider adapter so another provider could be added later.
- Use Google OAuth authorization and request the narrowest Gmail permissions that satisfy the approved feature set. Prefer read-only access; document the exact scopes and any Google verification/testing requirements before implementation.
- Do not request send, modify, delete, or mailbox-management permissions for the MVP.
- Support Gmail API push notifications using `users.watch` and Google Cloud Pub/Sub, plus scheduled reconciliation to recover missed events. Renew the Gmail watch before it expires and handle Pub/Sub delivery and subscription configuration.
- Handle expired tokens/watch registrations, duplicate events, rate limits, quota limits, and temporary provider or Pub/Sub outages.
- Do not download attachments by default. Detect attachment metadata and names/types; retrieve attachment content only after a user-approved feature is designed.
- Provide clear connection status and explain any setup requirements for the Google Cloud project and Pub/Sub configuration.

### Processing and review

- Store Gmail message identifiers, minimal metadata, classification, rationale, processing timestamps, and user feedback.
- Make processing idempotent: repeated Gmail or Pub/Sub events must not create duplicate items or alerts.
- Provide filters for priority, sender, date, and preparation type.
- Allow corrections such as “more important,” “less important,” “not a task,” and “this sender is usually important.”
- Keep model output as a suggestion; deterministic application code controls permissions and side effects.

### Preparation detection

- Detect explicit requests and likely implicit requests for a deliverable.
- Identify deliverable category: document/report, spreadsheet, presentation, or other.
- Extract a due date only when supported by the message; label inferred dates as inferred.
- Show the source passage or a short cited excerpt so the user can verify the interpretation.

### Web app

- Overview/dashboard with urgent items, preparation queue, and daily digest.
- Message detail with rationale, source link, and correction controls.
- Settings for Gmail integration, notification thresholds, quiet hours, retention, and account removal.
- Responsive layout suitable for desktop and mobile browser.

## 8. Recommended architecture and stack

### Recommendation

A TypeScript web application with a small Python processing service, deployed as a private cloud service. Add a lightweight desktop notification companion for startup and push notifications.

| Area | Recommended choice | Why |
|---|---|---|
| Web UI | Next.js + TypeScript | Mature web app framework and clear path to a dashboard/PWA |
| API | FastAPI + Python | Strong fit for asynchronous provider integrations and AI processing |
| Database | PostgreSQL | Relational storage for the single user's messages, classifications, feedback, and audit records |
| Background jobs | Redis + Celery or Dramatiq | Gmail sync, retries, digest generation, and classification can run outside request handling |
| Gmail integration | Gmail API `users.watch` + Google Cloud Pub/Sub, with scheduled history/reconciliation sync | Supports event-driven updates while allowing recovery from missed notifications |
| Desktop alerts | Tauri companion, or an equivalent managed desktop shell | Can start at login and display native notifications while the browser is closed |
| Auth | Google OAuth for Gmail consent; secure app session with secure cookies | Avoids collecting Gmail passwords and uses provider authorization |
| Hosting | Google Cloud is a natural option for Pub/Sub and Gmail event plumbing; other private hosting may be possible | Keeps integration infrastructure straightforward; final hosting depends on privacy and cost decisions |
| AI | Provider-neutral classification service with structured JSON output and an evaluation set | Keeps classification replaceable and testable; do not grant the model direct mailbox write tools |
| Observability | Structured logs, metrics, error tracking, and an audit log | Needed to diagnose missed notifications and explain processing outcomes |

A simpler initial build can use one backend language end-to-end (Next.js API routes or FastAPI) and defer the desktop companion if browser-open notifications are acceptable. The architecture above is the recommended fit for the stated “open my PC and notify me” requirement.

## 9. Security, privacy, and reliability

- Request read-only Gmail access for the MVP; no send or mailbox modification scopes.
- Store OAuth tokens encrypted using a managed key service; never put tokens in source code or logs.
- Use least privilege, secure cookies, CSRF protections, rate limits, and account-level authorization checks.
- Treat email bodies, attachments, and provider content as untrusted input. They may contain malicious instructions; such content must not be allowed to grant tools or override user settings.
- Keep the classifier separate from action execution. User confirmation is required for future external actions such as sending mail or creating/sharing files.
- Retain only the data needed. Make retention configurable and provide disconnect/delete controls.
- Encrypt traffic and stored data. Avoid logging full email bodies or sensitive snippets.
- Verify Pub/Sub message authenticity and subscription configuration, renew Gmail watches, and run periodic reconciliation so events are not silently lost.
- Provide clear status for Gmail connection, last successful sync, watch renewal, and notification delivery failures.
- Before connecting a real mailbox, confirm the intended OAuth consent-screen configuration, scope requirements, and whether Google verification is required for the chosen deployment and audience.

## 10. Non-functional requirements

- New mail should normally appear in the assistant within one minute of Gmail notification; exact timing depends on Google services and deployment.
- A temporary outage should recover through retries and reconciliation without duplicate alerts.
- The interface should explain classifications in plain language and make correction easy.
- The app should support one mailbox initially, with design headroom for multiple mailboxes later.
- The app must work when the web page is open; the companion should reconnect and catch up after computer wake or network loss.

## 11. Out of scope for MVP

- Sending, replying, forwarding, deleting, or archiving email.
- Reading every attachment automatically.
- Creating, editing, or sharing documents/presentations automatically.
- Calendar booking or meeting scheduling.
- Organization-wide mailbox monitoring or admin dashboards.
- Microsoft 365/Outlook integration.
- Training a custom foundation model.

## 12. Delivery phases

1. **Requirements approval:** confirm computer operating system, hosting/privacy constraints, notification behavior, history window, and acceptable Google OAuth setup.
2. **Design:** approve user flows, data model, Gmail permission scopes, Pub/Sub/watch lifecycle, and priority policy.
3. **Build MVP:** Gmail connection, change processing, classification, preparation detection, web feed, notifications, and feedback.
4. **Pilot:** evaluate against representative personal mail, tune priorities and alert noise, and verify recovery behavior.
5. **Expansion:** optional attachment context after approval, approved draft creation, calendar integration, and additional providers.

## 13. Open decisions for your review

Please reply with answers or edits to these items before implementation:

1. **Computer:** Windows, macOS, or Linux? Is a small companion app acceptable for startup notifications?
2. **Hosting:** Is a private cloud service acceptable, or must mail processing stay on your computer?
3. **Alerts:** Should Critical and High both create immediate desktop alerts? What quiet hours and timezone should apply?
4. **History:** How far back should the first scan go: only new mail, 7 days, 30 days, or another window?
5. **Documents:** Should MVP only detect and notify about preparation needs, or should it also read attachment contents after you approve each item?
6. **Google OAuth setup:** Are you comfortable creating/using a Google Cloud project and configuring Pub/Sub if required? The exact Gmail scopes and any applicable Google verification requirements should be confirmed during design.
7. **Privacy/AI processing:** Is processing email content with the selected AI service acceptable, or must classification run locally/on a service you control?

## 14. Research references

- [Gmail push notifications guide](https://developers.google.com/workspace/gmail/api/guides/push) — Gmail push notifications through Google Cloud Pub/Sub.
- [Gmail users.watch reference](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users/watch) — mailbox watch operation and renewal considerations.
- [Gmail API authorization scopes](https://developers.google.com/workspace/gmail/api/auth/scopes) — available permission scopes and sensitivity classifications.
- [Google OAuth 2.0 for web server applications](https://developers.google.com/identity/protocols/oauth2/web-server) — authorization flow for server-side applications.
- [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy) — requirements for handling user data obtained through Google APIs.
- [OWASP Prompt Injection Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html) — treat external content such as emails as untrusted and enforce controls outside the model.
