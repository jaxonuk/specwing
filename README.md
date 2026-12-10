<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/lockup-dark.svg">
    <img src="docs/media/lockup-light.svg" alt="Specwing" width="320">
  </picture>
</p>

<h3 align="center">From ticket to tested pull request.</h3>

<p align="center">
  Assign a ticket. Specwing's agents write the acceptance criteria, change the code in an isolated worktree,<br>
  run your real checks, repair what fails, and hand back a change with the proof attached.
</p>

<p align="center">
  <a href="https://github.com/jaxonuk/specwing/raw/refs/heads/main/release/0.2.0/Specwing-0.2.0-win-x64-setup.exe"><img alt="Download for Windows" src="https://img.shields.io/badge/Download-Windows%2011%20x64-4C6FFF?style=for-the-badge&logo=windows&logoColor=white"></a>
  <img alt="Version 0.2.0 beta" src="https://img.shields.io/badge/version-0.2.0%20beta-1B1F26?style=for-the-badge">
</p>

<p align="center">
  <a href="website/public/video/specwing-ad.mp4"><img src="docs/media/film-poster.jpg" alt="Watch the 48-second Specwing film" width="860"></a>
</p>

## Download

| | File | Size | SHA-256 |
|---|---|---|---|
| **Installer** (recommended) | [Specwing-0.2.0-win-x64-setup.exe](https://github.com/jaxonuk/specwing/raw/refs/heads/main/release/0.2.0/Specwing-0.2.0-win-x64-setup.exe) | 99 MB | see `release-manifest.json` |
| **Portable** (no install) | [Specwing-0.2.0-win-x64-portable.exe](https://github.com/jaxonuk/specwing/raw/refs/heads/main/release/0.2.0/Specwing-0.2.0-win-x64-portable.exe) | 91 MB | see `release-manifest.json` |

Beta for **Windows 11 x64**. You also need [Git for Windows](https://git-scm.com/download/win) on your `PATH`; Microsoft Edge (built in) or Google Chrome runs the browser checks.

> **The build is not code-signed yet.** Windows SmartScreen will show "Windows protected your PC" on first launch. Choose **More info → Run anyway**. You can check the download first:
> ```powershell
> Get-FileHash .\Specwing-0.2.0-win-x64-setup.exe -Algorithm SHA256
> ```

Build files and `release-manifest.json`: [`release/0.2.0`](release/0.2.0). Release notes: [`docs/releases/v0.2.0.md`](docs/releases/v0.2.0.md) (previous: [v0.1.0](docs/releases/v0.1.0.md)).

## How it works

1. **Assign.** Pick a repository, describe the change in plain language and choose what done means: a pull request, a deploy to staging or a local patch.
2. **Understand.** An analyst agent reads the ticket and the repository and writes observable acceptance criteria. If your answer would change what ships, Specwing asks once and can save it as a repository rule.
3. **Build in isolation.** Work happens in its own Git worktree and branch. Your working copy is never touched.
4. **Verify and repair.** Your repository's own checks run, including real browser flows. When one fails, the failure and its evidence go back to the agent for another round.
5. **Deliver with proof.** You get the change plus an acceptance record: which behaviors were verified, at which revision, by what evidence. Paste it into the PR as GitHub Markdown.

<table>
  <tr>
    <td width="50%"><img src="docs/media/assign.webp" alt="Assign a task"><br><sub><b>Assign.</b> Describe the ticket and choose the delivery target.</sub></td>
    <td width="50%"><img src="docs/media/decision.webp" alt="Acceptance criteria and a decision"><br><sub><b>Understand.</b> Criteria first; one question when it matters.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/repair.webp" alt="Automatic repair"><br><sub><b>Repair.</b> A browser check fails at the first revision and is repaired.</sub></td>
    <td><img src="docs/media/delivered.webp" alt="Delivered with 4 of 4 verified"><br><sub><b>Deliver.</b> 4 of 4 criteria verified at <code>ef63752</code>.</sub></td>
  </tr>
</table>

## What's inside

- **Acceptance records.** Every criterion links to the check, screenshot and revision that verified it.
- **Checks you can trust.** The runner, not the model, decides whether a check passed. Checks are read from the base revision; edits to them or to CI are reverted.
- **Studio.** A 2D pixel office where every agent has a desk in its role's room. See who is working, who is idle and which task needs your answer.
- **Hire agents with permissions.** Read, edit, delete, run commands, web access, MCP tools, checks, review and reports, with Viewer to Admin presets that Specwing enforces.
- **Skills & MCP.** Install skills from a catalog, a Git URL or a folder. Switch on MCP servers such as Playwright, Chrome DevTools or Context7 and give each agent a loadout.
- **Quick actions.** Fix a bug, build a UI feature, design a screen, make a short video, add tests, run a security audit and more, with prompt, skills and MCP servers pre-filled.
- **Dashboard.** Tokens, cache reads, spend and runs by agent, provider, model and repository, from what Claude Code and Codex report.
- **Works with** Claude Code, Codex and Google Antigravity CLI. A bundled demo fixture runs the whole flow offline.

<table>
  <tr>
    <td width="50%"><img src="docs/media/studio.webp" alt="Studio pixel office"></td>
    <td width="50%"><img src="docs/media/dashboard.webp" alt="Dashboard"></td>
  </tr>
</table>

## Try it in two minutes

1. Install and open Specwing.
2. Choose **Try sample ticket**, keep **Deliver to staging** and press **Assign**.
3. Answer the one question. Watch the browser check fail on the first revision, the repair, and the pass.
4. Open the **Report** tab and copy the acceptance record.

The sample runs on the offline demo fixture. To do real work, connect a repository and a provider CLI on the **Agents** page.

---

## For developers

### Status of this build

Read [`docs/BUILD-REPORT.md`](docs/BUILD-REPORT.md) before relying on anything. In short:

- **Verified** (on Linux, Node 22.23, Git 2.43, Chrome 153): the coordinator, SQLite store, worktree isolation, checks, browser flows, automatic repair, local patch delivery, Local staging, PR delivery against a stand-in GitHub, recovery, cancellation. 30 automated tests pass (12 unit, 18 integration). The renderer was exercised in Chrome through a development harness.
- **Not yet verified**: the Electron shell (main process, preload, tray, utility process), the Windows installer and portable build, and every live provider CLI. They are written but have not been launched. The first thing to do on Windows is the [first-run checklist](#first-run-on-windows).

### New in 0.2: Specwing Studio

Tell **Wing, the studio manager**, what you need; Wing hands each piece to the right teammate in an isometric studio and brings back only what needs you (Needs you board, Tasks, Pulse, Chat, Customize studio). Specwing is now an **agent workspace**: besides the ticket pipeline (BA, PM, developer, QA, reviewer, reporter) you can hire a **UI/UX designer, brand designer, motion & video producer, writer, data analyst and DevOps engineer**, hire whole squads in one click, and **sign in to Codex (ChatGPT), Claude Code (Claude plan or company SSO) and Gemini CLI (Google)** from the Agents page. See [docs/releases/v0.2.0.md](docs/releases/v0.2.0.md).

### What's new in this build

- **Brand refresh.** Graphite/slate/cobalt palette from the brand kit, the wing logo, a dark title bar, and an animated loading screen while the coordinator starts (`build/splash/`, can be turned off in Settings).
- **Studio** (`Ctrl+2`). A 2D office: each agent has a desk in its role's room (Planning, Build, QA lab, Review, Shipping) and waits in the Lounge when idle. Agents walk to their desk when they start work and show what they are doing. Click to select, Ctrl+click to select several, double-click to open the agent's terminal.
- **Direct agent jobs.** Select one or more agents and give each an independent job. Each writable job gets its own Git worktree and `specwing/job-*` branch, and the result is committed there. Read-only agents (reviewer) inspect and report. Jobs are separate from the acceptance pipeline.
- **Skills & MCP** (`Ctrl+3`). Install skills (folders with a `SKILL.md`) from a catalog, any https Git URL (including `…/tree/main/<path>` links) or a local folder. Switch on MCP servers (Playwright, Chrome DevTools, Context7, …) or add your own. Give each agent a loadout. Claude Code receives skills through `.claude/skills` in the worktree plus `--add-dir`, and MCP through a per-run `--mcp-config`. Codex receives `-c mcp_servers.*` overrides. Injected skill folders are removed before anything is committed.
- **Quick actions** (`Ctrl+Shift+A`). Fix a bug, build a UI feature, design a screen, make a short video (installs `mromidev/claude-animated-shorts`), add tests, refactor, review, security audit, docs, browser exploration and building an MCP server. Each one pre-fills the prompt, skills and MCP servers.
- **Pixel office Studio.** Agents are pixel characters with their own look and job title. They sit at desks in their role's room, wait in the Lounge, show a "?" when a task needs your answer, and "ASSIGN TASK/JOB" links show who handed out the work.
- **Hire agents and set permissions.** Hire as many agents as you need (Studio → Hire agent, or Agents page). Each agent has permissions — read, edit files, delete files, run commands, web access, MCP tools, run checks, review, report — with presets (Viewer, Reviewer, Contributor, Maintainer, Admin). Specwing enforces them: Claude Code gets `--disallowedTools Bash/WebFetch/WebSearch` when those are off, MCP servers are withheld without the MCP permission, and files deleted without the delete permission are restored before commit. Codex has no per-tool switch, so for Codex these rules go into the prompt and the delete rule is still enforced.
- **Dashboard** (`Ctrl+0`). Tokens per day (input/output), cache reads, spend, runs, tokens by agent, provider, model and repository, task/job status and recent activity. Token and cost figures come from what Claude Code and Codex report.
- **Repositories.** Click a repository to see its tasks, jobs and worktrees. Export a job's patch, discard finished jobs (removes their worktree and `specwing/job-*` branch), open the project terminal, or remove the repository from Specwing. Your folder and your own branches are never deleted.
- **Project terminal.** One terminal per repository (`cd` is remembered inside the repository). Task and job tabs show their live output.
- **Settings** (`Ctrl+,`). Default delivery target, repair rounds, notifications, system terminal, density and the loading screen.

Skills and MCP servers only reach live providers (Claude Code, Codex). The bundled demo fixture simulates jobs so you can try the Studio offline; it does not do real work.

### Requirements

- Windows 11 x64
- Git for Windows on `PATH`
- Node.js 22.18 or newer and pnpm 10 (to build from source; the installed app does not need Node)
- Microsoft Edge or Google Chrome (used headless for browser checks; Edge ships with Windows)
- Optional: GitHub CLI (`gh auth login`) for pull requests; Codex CLI, Claude Code CLI or Google Antigravity CLI for live work

### Commands

```powershell
pnpm install            # install dependencies
pnpm dev                # run the desktop app with hot reload
pnpm typecheck          # core + app TypeScript
pnpm test               # unit tests
pnpm test:integration   # real Git repositories, real checks, real browser
pnpm test:demo          # headless offline demo with a printed acceptance record
pnpm test:e2e           # build, then drive the Electron app with Playwright
pnpm build              # production bundles in out/
pnpm package            # NSIS installer + portable exe + release manifest (release/<version>/)
pnpm metrics            # export pilot metrics from %APPDATA%\Specwing\data
```

Integration tests need a Chromium-based browser. On Windows they find Edge automatically; elsewhere set `SPECWING_BROWSER` to its executable.

### First run on Windows

1. `pnpm install`, then `pnpm test` and `pnpm test:integration`. These exercise the engine on your machine with your Git and Edge.
2. `pnpm dev`. Choose **Try sample ticket**, keep **Deliver to staging**, press **Assign**, answer the one question, and watch the browser check fail at the first revision and pass after the repair.
3. `pnpm test:e2e` to drive the same flow through the real Electron shell.
4. `pnpm package`, install `release\0.2.0\Specwing-0.2.0-win-x64-setup.exe` on a clean Windows profile and repeat step 2 from the Start menu. Then run the portable exe from a folder whose path contains spaces.
5. Record the results in `docs/BUILD-REPORT.md`.

### Architecture

```
Renderer (React, sandboxed)  ──typed preload API──▶  Main process (window, tray, menus, dialogs, IPC validation)
                                                         │ utilityProcess
                                                         ▼
                                    Coordinator (single owner of SQLite + queue)
                                    ├─ adapters: fixture · Codex · Claude Code · Antigravity
                                    ├─ git: worktrees from the recorded base SHA, commits, patches
                                    ├─ checks: repository-approved commands + declarative browser flows
                                    └─ delivery: local patch · pull request (gh) · Local staging
```

- **The runner decides transitions.** Model output proposes work and explains it. Whether a command passed, a PR exists or a deployment is serving the right revision comes only from the system that performed the action.
- **Checks come from the base revision.** `specwing.json` is read from the recorded base commit, and edits to it (and to CI workflows) by a worker are reverted, so a worker cannot weaken the checks that judge it.
- **Browser flows are declarative.** Workers write `tests/e2e/*.flow.json` (open, click, expect enabled/disabled/text, screenshot). The runner executes a fixed vocabulary against the candidate's own origin only.
- **Project code runs without credentials.** Checks and previews get a scrubbed environment and a disposable home directory. Only the delivery layer pushes branches or opens PRs, using your existing `gh` sign-in.
- **No shell.** Every process is started with an argument vector. Ticket text reaches provider CLIs on stdin.
- **Events are persisted before windows hear about them.** A reopened window reads a snapshot and continues from its cursor.

#### Repository configuration (`specwing.json`)

```json
{
  "checks": [
    { "id": "unit", "label": "Unit tests", "kind": "command", "command": ["node", "--test", "tests/*.test.ts"], "criteria": ["AC-3"] },
    { "id": "browser", "label": "Browser flows", "kind": "browser", "flows": "tests/e2e" }
  ],
  "start": { "command": ["node", "src/server.ts"], "readyPath": "/__health", "revisionPath": "/__revision" },
  "protectedPaths": ["specwing.json"],
  "staging": { "kind": "local", "environment": "Local staging", "requiredChecks": ["unit", "browser"], "trigger": "branch", "smokeFlow": "tests/e2e" }
}
```

Without this file, Specwing still implements and delivers, but every criterion stays **Unverified** and the record says so.

### Data locations

- App data, database and logs: `%APPDATA%\Specwing\data`
- Task worktrees: `%APPDATA%\Specwing\data\worktrees` (outside the installation and ASAR)
- Sample repository: `%APPDATA%\Specwing\data\sample-repos\northwind-storefront`

### Docs

- [Demo walkthrough](docs/DEMO-WALKTHROUGH.md)
- [Pilot guide](docs/PILOT-GUIDE.md)
- [Build report](docs/BUILD-REPORT.md)
- [Second sample issue for live providers](docs/sample-issues/low-stock-badge.md)
