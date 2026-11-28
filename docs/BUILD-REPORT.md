# Specwing 0.1.0 · Build report

Written in Specwing's own acceptance-record format. **Passed** means an automated check ran and passed in the environment named in the row. **Unverified** means the code exists but nobody has run it there yet. Nothing below is marked Passed on the strength of code review alone.

## Environments

| ID | Environment | Toolchain actually used |
|---|---|---|
| E1 | Linux x64 build container (no network) | Node 22.23.5 (type stripping, `node:sqlite`), Git 2.43.0, Chrome for Testing 153.0.8010.12 via Playwright 1.63.0, TypeScript 7.0.2, esbuild 0.28.2, React 19.2.8 |
| E2 | Windows 11 x64 (the target) | **Not run.** Electron 39.2.0 and electron-builder 26 are pinned in `package.json` but were not installed: the build environment had no package registry access. |

## Summary

**21 of 42 criteria verified** in E1 · 0 failed · 21 unverified (all of them need Windows, Electron or a live provider).

## Acceptance record

### Engine and demo path

| ID | Requirement | Result | Evidence | Checked in |
|---|---|---|---|---|
| B-1 | Sample ticket: first browser check fails on a real regression (White / M stays disabled after switching from Black) | ✅ Passed | `tests/integration/runner.test.ts` › demo path; log asserts `Expected [data-size="M"] to be enabled`; [failure screenshot](screenshots/browser-check-failure-white-m.png) | E1 |
| B-2 | Automatic repair applies a small visible fix; second run passes at a distinct revision with real logs | ✅ Passed | same test: browser `failed` → `passed`, revisions differ, 4 of 4 criteria at the final SHA | E1 |
| B-3 | Exported patch applies to a fresh clone at the recorded base SHA | ✅ Passed | delivery verifies with `git am` on a new clone; asserted in demo, moving-base and Unicode tests | E1 |
| B-4 | Local patch delivery never claims to be a pull request | ✅ Passed | demo test asserts no `pull_request` receipt | E1 |
| B-5 | Local staging serves the exact candidate revision, smoke check passes, URL returned | ✅ Passed | staging test fetches the page and matches `build <sha>` | E1 |
| B-6 | Staging with the wrong revision shows failure and keeps diagnostics | ✅ Passed | staging test, `expectRevision` mismatch → `not the approved revision` | E1 |
| B-7 | Staging is not triggered when required checks are red | ✅ Passed | `maxRepairRounds: 0` test → blocked, no staging receipt | E1 |
| B-8 | Two tickets on one repo run in parallel on distinct branches and worktrees; owner checkout, HEAD and uncommitted files untouched | ✅ Passed | parallel test | E1 |
| B-9 | Pressing Assign twice does not start a second run | ✅ Passed | idempotency tests (coordinator and over the host RPC) | E1 |
| B-10 | Missing test runtime gives an actionable blocked state | ✅ Passed | missing-runtime test | E1 |
| B-11 | Provider quota pauses with checkpoint intact; retry finishes without redoing planning | ✅ Passed | quota test | E1 |
| B-12 | Restart: uncertain provider call is not replayed; retry resumes | ✅ Passed | restart test | E1 |
| B-13 | Externally removed worktree is reconciled with an explanation | ✅ Passed | worktree-removed test | E1 |
| B-14 | Cancel stops the owned child process tree | ✅ Passed | cancel test checks the grandchild PID is gone (POSIX process groups; Windows path uses `taskkill /T /F`, see W-6) | E1 |
| B-15 | Pause stops after a safe checkpoint and resumes | ✅ Passed | pause test | E1 |
| B-16 | Stale evidence records why; manual acceptance records author and reason | ✅ Passed | stale-evidence test | E1 |
| B-17 | Protected paths, `.git` writes, traversal and symlink escape are refused; Unicode filenames and paths with spaces work | ✅ Passed | protected-paths test, `assertInside` unit test; all integration data dirs contain spaces and `ü` | E1 |
| B-18 | PR mode: pushes the branch, opens one PR, reuses it on duplicate delivery, finds it after a crash, does not reopen a closed PR | ✅ Passed | `tests/integration/github.test.ts` against a local bare repo and a stand-in `gh` (see G-1 for real GitHub) | E1 |
| B-19 | Events are persisted before windows are notified; the coordinator host only answers whitelisted methods | ✅ Passed | `tests/integration/host.test.ts` (live event sequence equals persisted sequence; unknown method rejected) | E1 |

### Desktop shell and packaging (Windows)

| ID | Requirement | Result | Evidence needed | Checked in |
|---|---|---|---|---|
| W-1 | `pnpm install && pnpm build` succeeds; `pnpm typecheck` clean for main, preload and renderer | ⚠️ Unverified | Core typecheck is clean in E1. App typecheck needs `electron` and `@types/react`, which were not installable | — |
| W-2 | `pnpm dev` launches the window; first run shows Open repository / Try sample ticket | ⚠️ Unverified | The renderer was exercised in Chrome through `scripts/ui-harness.ts` ([screens](screenshots/)); the Electron window itself was not launched | — |
| W-3 | `node:sqlite` loads in the Electron 39 utility process | ⚠️ Unverified | No native module is used; this relies on Electron shipping Node ≥ 22.13 with SQLite enabled. Verify first; if absent, swap `src/core/db.ts` to `better-sqlite3` | — |
| W-4 | Preload exposes only the domain API; sender-frame validation; navigation, new windows and permissions denied | ⚠️ Unverified | `tests/e2e/desktop.e2e.ts` asserts `window.require` is undefined and no `ipcRenderer` is exposed | — |
| W-5 | Single-instance lock focuses the existing window | ⚠️ Unverified | e2e test 2 | — |
| W-6 | Cancel kills the process tree on Windows | ⚠️ Unverified | `taskkill /pid <pid> /T /F` path in `src/core/proc.ts` | — |
| W-7 | Minimize, close to tray with one-time explanation, reopen from tray, Quit checkpoints and stops subprocesses | ⚠️ Unverified | Manual check on Windows | — |
| W-8 | Quit and relaunch retain task and artifacts | ⚠️ Unverified | e2e test 1 (relaunch section) | — |
| W-9 | OS notification opens the matching task | ⚠️ Unverified | Manual check | — |
| W-10 | Embedded read-only preview in its own session with no preload | ⚠️ Unverified | Manual check: Preview tab after a staging delivery | — |
| W-11 | NSIS installer and portable exe produced; manifest has sizes and SHA-256 | ⚠️ Unverified | `pnpm package` → `release/0.1.0/release-manifest.json` | — |
| W-12 | Installed app from the Start menu on a clean profile completes the offline demo | ⚠️ Unverified | Manual check | — |
| W-13 | Portable build from a path containing spaces completes the offline demo | ⚠️ Unverified | Manual check | — |
| W-14 | Second launch while a task is working; updates still go to the right task after switching tickets | ⚠️ Unverified | Manual check | — |
| W-15 | Code signing | ⚠️ Unverified | Unsigned unless `CSC_LINK` is set at package time. SmartScreen will warn | — |

### Providers and GitHub

| ID | Requirement | Result | Evidence needed | Checked in |
|---|---|---|---|---|
| P-1 | Codex CLI: probe, headless run, cancel, outcome parsing | ⚠️ Unverified | Team → Verify with live call; then assign the [low-stock ticket](sample-issues/low-stock-badge.md) | — |
| P-2 | Claude Code CLI: same | ⚠️ Unverified | Same | — |
| P-3 | Antigravity CLI: same. The adapter's flags (`--headless --output-format json`) were not confirmed against vendor docs; the probe disables headless runs if `--help` doesn't list them | ⚠️ Unverified | Read the installed version's headless docs, adjust `src/core/adapters/cli.ts`, verify | — |
| P-4 | One live provider powers the whole team; three providers exchange structured handoffs on one ticket | ⚠️ Unverified | Needs live connections | — |
| P-5 | Windows `.cmd` shim resolution to a Node entry point | ✅ Passed (logic) | Unit test with a synthetic npm shim; real shims unverified | E1 |
| G-1 | Real GitHub PR in a separately authorized test repository | ⚠️ Unverified | `gh auth login`, add `origin`, choose Prepare pull request | — |
| G-2 | Issue URL import and repository-mismatch refusal | ✅ Passed (mismatch) | Mismatch refusal tested; live `gh issue view` unverified | E1 |
| G-3 | Remote staging via an approved GitHub workflow | ⚠️ Unverified | Not implemented in this beta: assignments are refused with an explanation. Only Local staging is available | — |

## Known gaps

- **Remote staging and merge-before-staging** are not implemented. The delivery-target boundary (`deliver()` in `src/core/coordinator.ts`) is where they go.
- **Interactive PTY sessions** are not implemented. The run output drawer is output-only and labeled so.
- **WSL adapter** is not implemented. Connections record their host (`windows-native`) so one can be added.
- **Parallel subtasks within one ticket** are serialized; parallel independent tickets work (B-8).
- **Hunk notes** carry across a repair only when the anchored line text appears exactly once in the new diff. Otherwise they are shown with the earlier diff.
- **Fonts**: the UI asks for Geist or Inter and falls back to Segoe UI Variable; no font files are bundled.
- **The renderer harness** (`scripts/ui-harness.ts`) is a development tool that serves the UI over HTTP. The desktop app never does this.

## Exact commands run in E1

```
node --test "tests/unit/*.test.ts"                    # 12 passed
node --test --test-concurrency=1 "tests/integration/*.test.ts"   # 18 passed (≈56 s)
node scripts/run-demo.ts --target staging             # delivered to Local staging
tsc -p tsconfig.core.json                             # clean
```

Integration tests located Chrome through `SPECWING_BROWSER` defaults and Playwright through `SPECWING_PLAYWRIGHT_PATH`. On Windows they use Edge and the `playwright-core` dependency.
