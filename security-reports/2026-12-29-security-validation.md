# Security validation, 29 December 2026

First run of the 17 checks in the build guide, section 5. Scope: branch `phase-8-release` (working tree) and the
Windows package built from it.

## Result

| Result | Checks |
|---|---|
| Pass | 1, 2, 3, 4, 5, 6, 8, 10, 11, 13, 14, 16 |
| Fail | 7, 12, 17 |
| Not applicable | 9, 15 |

Nothing has been fixed yet. The guide requires approval first.

## Checks

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | API keys and environment variables | Pass | Scan of built output and package contents found no credential patterns. `.env.example` holds placeholders only. |
| 2 | Hidden admin routes | Pass | No server or roles. 23 IPC handlers, all registered through `handle()` for a named feature; no `ipcMain.on`. No debug screens. |
| 3 | Authentication | Pass | Google OAuth with PKCE (S256) and `state`, system browser, scope `gmail.readonly` only. Covered by tests; sign-in confirmed by the owner. |
| 4 | Access to data | Pass | One account at a time. Data folder permissions: the owner, Administrators and SYSTEM. |
| 5 | Input validation | Pass | Every handler that takes input validates it with zod. A backup file is applied only if all of it is valid. |
| 6 | XSS | Pass | No `innerHTML`, `eval` or similar in the source. Built CSP allows only the app's own scripts and no connections. Sandbox and context isolation on, Node integration off. |
| 7 | Rate limiting and resource use | **Fail** | Gmail pacing, backoff, alert grouping and retry limits are in place. Finding F1: one crafted email can stall the app. |
| 8 | Endpoints | Pass | No public endpoint. IPC senders are checked. The sign-in listener binds `127.0.0.1`, checks host, path and `state`, and closes after use. Ollama is called only on `127.0.0.1`. |
| 9 | CORS | Not applicable | No HTTP API. The sign-in listener serves one static page and sends no CORS headers. |
| 10 | Security headers | Pass | CSP set; navigation and new windows blocked; permission requests refused; sign-in page sends CSP, `nosniff`, no-store and no-referrer. |
| 11 | Debug mode | Pass | Packaged app has DevTools off, refuses remote-debugging and inspect switches (tested: exit code 1, no data created), and has RunAsNode, NODE_OPTIONS and inspect fuses off. See F3. |
| 12 | Dependencies | **Fail** | Shipped packages: 0 known vulnerabilities. Build tools: 1 high (`tar`) and 7 moderate, all under `electron-builder` (F2). One unneeded package ships (F4). Lockfile committed; Electron 45.8.2 is the latest. |
| 13 | Exposed files | Pass | Package (606 files) has no `.env`, source maps, tests or credential patterns. |
| 14 | Database | Pass | File is encrypted (checked on a packaged first run). Key protected by Windows. Values are bound parameters; SQL text is built only from constants in the code. |
| 15 | Password hashing | Not applicable | The app stores no passwords. |
| 16 | Secrets in Git | Pass | All 6 commits on all branches: no credential patterns, no `.env`, token, key or database files. No remote is configured. |
| 17 | Full audit | **Fail** | Checks 7 and 12 fail. The code was reviewed by hand; the `/security-review` command was not run. |

## Findings and proposed fixes

| ID | Severity | Finding | Proposed fix |
|---|---|---|---|
| F1 | High | `htmlToText` (`app/src/main/classify/content.ts`) takes quadratic time on many unclosed `<br` or `<style>` tags. Measured: 7.8 s at 50,000 characters for `<br`; the input limit is 200,000, so about two minutes, during which the window and alerts freeze. The message stays unranked and is retried, so it repeats. Anyone who can email the owner can trigger it. | Replace the tag patterns with a single forward pass over the text, lower the input limit, and add a test with hostile input. |
| F2 | Moderate (build only) | Advisories in `tar`, `minimatch` and `semver`, used by `electron-builder` while packaging. None ship in the app. | Pin patched versions with npm `overrides`, rebuild the installer and test it. |
| F3 | Low | The `GrantFileProtocolExtraPrivileges` fuse is still on. | Turn it off and check that the packaged window still loads. |
| F4 | Low | `node-addon-api`, a build-time library, is inside the package. | Exclude it from the package. |

## Risks to accept or change

| Risk | Note |
|---|---|
| Another program on this PC could answer on Ollama's port while Ollama is stopped, and receive email text | Needs software already running on the PC. Ollama has no password. |
| The installer is not signed | Windows SmartScreen warns. Signing needs a paid certificate. |
| The backup file is not encrypted | It holds settings and the sender addresses in your rules. |
| `oauth.env` in the app's data folder is plain text | It holds the desktop client ID and secret, which Google does not treat as confidential. It grants no mailbox access by itself. |
| Malware under your Windows account can read the data | Recorded in the design. |

## Other tests on this build

Type check and lint clean; 78 unit tests (run one file at a time, because the PC was fully loaded); 1 window test.
The packaged app was started with a temporary profile and created its encrypted database. Its screens were **not**
checked automatically, because the release fuses block the test tool.
