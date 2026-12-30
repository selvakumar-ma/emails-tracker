# Security validation, 30 December 2026 (second run of the day)

Third run of the 17 checks in the build guide, section 5, after the ranking failure fixes. Scope: `master` at
`5e8a455` and a Windows package built from the same code.

## Result

| Result | Checks |
|---|---|
| Pass | 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 16, 17 |
| Fail | none |
| Not applicable | 9, 15 |

No new findings.

## Checks

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | API keys and environment variables | Pass | No credential patterns in tracked files or build output. `.env` is ignored by Git. |
| 2 | Hidden admin routes | Pass | 23 IPC handlers, all through `handle()`. No other `ipcMain` use. |
| 3 | Authentication | Pass | OAuth code unchanged; unit tests pass. A live sign-in was not repeated. |
| 4 | Access to data | Pass | Data folder: the owner, Administrators and SYSTEM only. |
| 5 | Input validation | Pass | No handlers added or changed; zod validation as before. |
| 6 | XSS | Pass | No `innerHTML`, `dangerouslySetInnerHTML` or `eval`. Screens and CSP unchanged. |
| 7 | Rate limiting and resource use | Pass | Gmail pacing unchanged. Failed rankings now wait 5 minutes, 30 minutes, then 2 hours. Hostile inputs took at most 181 ms. |
| 8 | Endpoints | Pass | Sign-in listener unchanged. The one new request, unloading a model, goes to Ollama on `127.0.0.1`. |
| 9 | CORS | Not applicable | No HTTP API. |
| 10 | Security headers | Pass | CSP, navigation and permission blocking unchanged. |
| 11 | Debug mode | Pass | Nine spellings of the debugging switches: no data created, port silent, exit code 1. See the note below. |
| 12 | Dependencies | Pass | `npm audit`: 0 vulnerabilities. Electron 45.8.3 is the latest. Lockfile committed. |
| 13 | Exposed files | Pass | `app.asar` (589 entries): no `.env`, source maps, tests, database or key files. |
| 14 | Database | Pass | Packaged first run creates an encrypted database. No SQL changes that take outside text. |
| 15 | Password hashing | Not applicable | The app stores no passwords. |
| 16 | Secrets in Git | Pass | All 8 commits: no credential patterns. No remote. |
| 17 | Full audit | Pass | Checks 1 to 16 pass or do not apply. The new changes were reviewed by hand; `/security-review` cannot run without a remote. |

The new log field holds an error type such as `model:http_500`; the app log holds no addresses.

## Note on check 11

In the first run after the build, the three `--inspect` spellings were still running after 9 seconds, with no data
created and no port open. In a rerun they exited with code 1 within 2 seconds. The cause of the slow exit was not
found.

## Risks to accept or change

Unchanged from the earlier report of 30 December: Ollama has no password, the installer is unsigned, the backup file
is not encrypted, a restored retention period applies at once, `oauth.env` is plain text, and malware under your
Windows account could read the data.

## Other tests on this code

Type check and lint clean; 89 unit tests; 1 window test. The installer itself was built but not run.
