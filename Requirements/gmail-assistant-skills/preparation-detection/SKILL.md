---
name: preparation-detection
description: Find emails that ask the user to produce a document, report, spreadsheet, or presentation, and show the deliverable type, due date, a short summary, and a suggested next step with the cited source passage. Use this whenever the user asks which emails need preparation work, why an email was flagged as a deliverable, how due dates are derived, or when designing the preparation queue.
---

# Preparation detection

## As built (30 December 2026)

This section describes the app in `desktop/`, `frontend/` and `core/`. Where it differs from the text below, this section is correct; the rest is kept as the original requirement.

- Detection is part of the classification call. The excerpt is checked against the subject and body while the body is in memory, and dropped if it is not there.
- The next step is chosen by code from the fixed list, not by the model.
- "Not a task" removes the item and blocks the same deliverable type from the same sender.
- The Preparation screen groups items into Overdue, Next 7 days, Later and No deadline stated, soonest first. Handled items are hidden.

Not built: a separate confidence for the deliverable type.

## Purpose
Surface emails that imply work the user must prepare, so they start early. The MVP only detects and explains. It never creates, edits, or sends a deliverable.

## What counts as a preparation request
- Explicit: "Please prepare a presentation for Monday", "send me the Q1 spreadsheet", "draft the report".
- Implicit: "Can you go through the attached brief and share your thoughts before the call" when the attachment is a brief, or a forwarded request with no direct ask but a clear deliverable.
- Not a request: FYI attachments, newsletters, invoices, receipts, or "see attached" with no action.

## Deliverable categories
- `document` — report, memo, proposal, written analysis.
- `spreadsheet` — table, budget, model, tracker, data file.
- `presentation` — slides, deck.
- `other` — anything else the user would need to produce.

Classify by the verbs and nouns in the request and by attachment type (`.docx`, `.xlsx`, `.pptx`, `.pdf`) using metadata only. Do not open attachments in the MVP.

## Output for each item
- Email link, sender, subject, received time.
- Deliverable type and confidence.
- Due date with `explicit` or `inferred` label, following the same rules as `message-classification`.
- A three-sentence summary of the requested work, written by the model and checked against the excerpt.
- A cited excerpt: the exact sentence or two from the email that supports the detection. The user must be able to verify it.
- Suggested next step, chosen from a fixed list: "review the attached brief", "prepare a presentation outline", "draft the report outline", "reply to confirm the deadline". No free-form action text.

## Rules
- Detection is a suggestion. Keep a `user_confirmed` flag; the user can mark an item "not a task", which feeds `feedback-preferences`.
- Items older than the configured window or already marked handled leave the queue but stay in the audit trail.
- Never auto-create a calendar event, task, or file. Those belong to a later, separately approved feature.
- The cited excerpt must appear verbatim in the stored email body or snippet. If the check fails, drop the item from the queue and record a reason.

## Deadline logic
- Explicit dates in the text are used as written.
- Relative dates ("by end of week") are resolved using the received time and the user's timezone, and marked `inferred`.
- No date found: show "no deadline stated" rather than guessing.

## Acceptance checks
- Every queue item has a verifiable excerpt that matches the email text.
- A test set of pure FYI emails produces no preparation items.
- Marking an item "not a task" removes it from the queue and stops similar detections from the same sender pattern.
