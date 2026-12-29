# Phase 1: design and threat model

Status: **approved** on 29 December 2026. Companion to [BUILD_GUIDE.md](BUILD_GUIDE.md).

## 1. Approved decisions

| # | Topic | Decision |
|---|---|---|
| D1 | New mail detection | Check Gmail every 60 seconds with `history.list`. Drop Pub/Sub for version 1 (see section 2) |
| D2 | First scan | Last 7 days |
| D3 | Desktop alerts | Critical and High; each can be turned off |
| D4 | Quiet hours | 22:00 to 07:00 every day, India Standard Time (from this PC). Critical does not break them unless you enable it |
| D5 | Daily digest | 08:00 |
| D6 | Alert text | Sender and subject only |
| D7 | Retention | Mail metadata and classifications 90 days, audit 1 year, rules until removed |
| D8 | Local model | Start with a quantised 3–4B instruction model; choose by measurement in Phase 6 |
| D9 | Backups | No database key export. Back up rules and settings only; mail data can be synced again from Gmail |

## 2. Why D1 changes the earlier plan

Pulling from Pub/Sub needs its own Google Cloud permission, which the module skills do not cover. It would mean either adding the broad `pubsub` scope to your sign-in or keeping a long-lived service account key on the PC.

Checking `history.list` once a minute costs 2 quota units per call against a limit of 6,000 per minute. It meets the one-minute target with one scope, no extra secret and no topic setup. The cost is that the requirements draft asks for `users.watch`, so you approved this change. The sync code keeps a trigger interface, so Pub/Sub can be added later.

## 3. Data flow

```mermaid
flowchart LR
  subgraph Google
    G[Gmail API]
    O[Google sign-in]
  end
  subgraph PC[Your PC]
    B[System browser]
    M[Main process: sync, rules, alerts]
    L[Ollama on 127.0.0.1]
    D[(Encrypted SQLite)]
    K[Windows key protection]
    U[Interface, sandboxed]
  end
  B <--> O
  B -- one-time code --> M
  G -- mail, read only --> M
  M -- email text --> L
  L -- JSON result --> M
  M <--> D
  K --> M
  M <-- typed IPC --> U
```

Email content goes from Google to this PC and nowhere else. The app's only outbound connections are to Google and to Ollama on the same machine.

## 4. Data kept

| Data | Stored | Protection |
|---|---|---|
| Refresh token, database key | Yes | `safeStorage` (Windows DPAPI) |
| Sender, subject, short snippet, IDs, times | Yes | Encrypted database |
| Rationale, evidence excerpt (200 characters), summary | Yes | Encrypted database |
| Full body | No, held in memory while classifying | Discarded |
| Attachments, raw mail, model prompts | No | Not collected |
| Logs | IDs and codes only | Size limit, redaction |

**Scope:** `gmail.readonly` only.

## 5. Threats and controls

| Threat | Control | Tested in phase |
|---|---|---|
| Email text instructs the model (prompt injection) | Model has no tools; output is schema-checked; code decides alerts; suspicious phrases flagged | 6 |
| Script or tracking content in an email | Render as plain text; strict CSP; no remote content | 7 |
| Interface compromised | Sandbox, context isolation, no Node access; IPC inputs validated | 2 |
| Malicious link opened from the app | Only `https://mail.google.com` links are opened, in the system browser | 7 |
| Sign-in code intercepted | PKCE, `state` check, loopback port open only during sign-in | 4 |
| Token or database copied from the disk | Database encrypted; key protected by Windows | 3 |
| Secrets committed to Git | `.gitignore`, `.env.example`, secret scan | 2, 8 |
| Vulnerable or malicious package | Pinned versions, lockfile, `npm audit`, few dependencies | 2, 8 |
| Ollama reachable from the network | Keep it bound to `127.0.0.1`; warn at startup otherwise | 6 |
| Missed or repeated mail | Checkpoint after storage; unique message and alert keys | 5 |

**Risks that remain**
- Malware running under your Windows account can use the same key protection and read the data.
- Other programs on this PC can call Ollama, which has no password.
- A model can rank mail wrongly. Uncertain items and your corrections limit this but do not remove it.
- Windows 10 is past its standard support date. Check that this PC still receives security updates.

## 6. Order of ranking rules

Added in Phase 6, approved by the owner: mail in Gmail's Promotions or Social category is ranked Low without the model. It does not apply to mail marked Important or starred, or whose subject reads like security or payment mail.

1. Model result, checked against the schema. Invalid twice means Uncertain.
2. Low confidence means Uncertain.
3. Built-in rules: automated mail without an action is never Critical; security mail from a sender you have no history with is never Low.
4. Your rules, applied last, within the limits in the feedback module.
5. Alert policy, then quiet hours, snooze and duplicate check.

## 7. Gaps found in the module skills

| Gap | Resolution |
|---|---|
| Excerpt is checked against a body that is not stored | Check during processing, while the body is in memory |
| Rule needs contacts, which the scope does not give | Use sender history |
| Security-mail rule has no field to detect it | Add `security_related` to the model output |
| Quiet hours apply only on workdays, so weekends have none | Apply every day (D4) |
| Tech stack offers key export; storage module says a backup needs the Windows key | No export (D9) |
| Rule order is referenced but not defined | Section 6 |

## 8. This PC

| Item | Found | Effect |
|---|---|---|
| Memory | 11.9 GB, 3.1 GB free when checked | Small model only; close heavy programs if classification is slow |
| Processor | Intel i5-7300HQ | Classify one message at a time in the background; the first scan may take a while |
| Disk | 69 GB free | Enough |
| Ollama | Not found on the command path | Install before Phase 6 |
| Node | 21.7.3 | Upgrade to a supported LTS before Phase 2 |

## 9. Needed from you later
- **Phase 2:** permission to upgrade Node.
- **Phase 4:** a Google Cloud project with a Desktop sign-in client and the Gmail API enabled. I will give the steps and you confirm in the console that the sign-in does not expire weekly.
