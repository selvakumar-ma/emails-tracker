# Security validation, 30 December 2026

Second run of the 17 checks in the build guide, section 5, after the interface redesign. Scope: branch
`phase-8-release` (working tree, not committed) and a Windows package built from it today.

## Result

| Result | Checks |
|---|---|
| Pass | 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 16, 17 |
| Fail | none |
| Not applicable | 9, 15 |

The first pass found one failure (F5, checks 11 and 17) and one update (F6). Both fixes were approved, applied and
retested the same day. The results below are those after the fixes.

## Checks

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | API keys and environment variables | Pass | No credential patterns in tracked or new files or in the build output. `.env` is ignored by Git; `.env.example` holds placeholders. |
| 2 | Hidden admin routes | Pass | 23 IPC handlers, all through `handle()`, which checks the sender. No other `ipcMain` use. No debug screens. |
| 3 | Authentication | Pass | OAuth code is unchanged since the last report; its unit tests pass. A live sign-in was not repeated. |
| 4 | Access to data | Pass | One account at a time. Data folder: the owner, Administrators and SYSTEM only. |
| 5 | Input validation | Pass | Handlers that take input validate it with zod. A backup is applied only if all of it is valid. The redesign added no handlers. |
| 6 | XSS | Pass | No `innerHTML`, `dangerouslySetInnerHTML` or `eval`. The new screens render mail text as React text. CSP unchanged; no console or CSP errors while driving the screens with sample data. |
| 7 | Rate limiting and resource use | Pass | Gmail backoff and alert limits unchanged. Hostile 200,000-character inputs through the text parsing took at most 178 ms. |
| 8 | Endpoints | Pass | Only the sign-in listener: `127.0.0.1`, checks method, host, path and `state`, closes after use. |
| 9 | CORS | Not applicable | No HTTP API. |
| 10 | Security headers | Pass | CSP set; navigation, new windows and permission requests blocked. |
| 11 | Debug mode | Pass | DevTools off and Node inspect fuse off. The rebuilt package refused nine spellings of the debugging switches (exit code 1, no data created, port silent) and started normally without them. |
| 12 | Dependencies | Pass | `npm audit`: 0 vulnerabilities, shipped and build tools. Lockfile committed. Electron 45.8.3 (F6). |
| 13 | Exposed files | Pass | `app.asar` (589 entries): no `.env`, source maps, tests, database or key files. |
| 14 | Database | Pass | Packaged first run creates an encrypted database. SQL text is built only from constants; values are bound. |
| 15 | Password hashing | Not applicable | The app stores no passwords. |
| 16 | Secrets in Git | Pass | All 6 commits: no credential patterns, and the only environment file is `.env.example`. No remote. |
| 17 | Full audit | Pass | Checks 1 to 16 pass or do not apply. `/security-review` could not run (no `origin/HEAD`, as there is no remote), so the changes were reviewed by hand. |

## Findings

| ID | Severity | Finding | Fix applied |
|---|---|---|---|
| F5 | Medium | The installed app refuses `--remote-debugging-port` but not the `-` or `/` spellings, which Windows Chromium also accepts. Confirmed on today's package: the port answered. A program able to start the app under your account could then drive its window and read the listed mail data. | Fixed. `app/src/main/security.ts` refuses all three prefixes, ignores surrounding spaces and also asks Electron (`app.commandLine.hasSwitch`). Unit tests added; package retested. |
| F6 | Low | Electron 45.8.3 came out on 30 December; the app uses 45.8.2. Its notes include unspecified Chromium backports and do not name a security fix. | Fixed. Updated to 45.8.3, rebuilt and retested. |

## Earlier findings (29 December), rechecked

| ID | Status |
|---|---|
| F1 slow HTML parsing | Fixed: single pass, hostile-input test, timings above. |
| F2 build tool advisories | Fixed: `npm audit` reports none. |
| F3 file protocol fuse | Fixed: `GrantFileProtocolExtraPrivileges` is off. |
| F4 `node-addon-api` in package | Fixed: not in the package. |

## Risks to accept or change

| Risk | Note |
|---|---|
| Another program could answer on Ollama's port while Ollama is stopped, and receive email text | Needs software already running on the PC. |
| The installer is not signed | Windows SmartScreen warns. |
| The backup file is not encrypted | It holds settings and sender addresses from your rules. |
| Restoring a backup applies its retention period at once | A short period in the file deletes older stored mail data. |
| `oauth.env` in the app's data folder is plain text | Desktop client ID and secret; no mailbox access by itself. |
| Malware under your Windows account can read the data | Recorded in the design. |

## Other tests on this build

Type check and lint clean; 86 unit tests; 1 window test. The packaged app was started with temporary profiles and its
interface loaded. The installer itself was built but not run. Its screens were not checked automatically; the screenshots of the new design came from the
unpackaged build.
