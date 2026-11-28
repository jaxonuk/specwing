// Fill these in when the Windows build is published.
export const VERSION = '0.1.0';
export const REPO = 'https://github.com/jaxonuk/specwing';
const R = `${REPO}/releases/download/v${VERSION}`;

// GitHub Releases. Publish with scripts/publish-release.ps1 at the repo root.
export const DOWNLOADS = {
  installer: `${R}/Specwing-${VERSION}-win-x64-setup.exe`,
  portable: `${R}/Specwing-${VERSION}-win-x64-portable.exe`,
  releases: `${REPO}/releases`
};

export const NAV = [
  { href: '#film', label: 'Film' },
  { href: '#tour', label: 'Product' },
  { href: '#proof', label: 'Acceptance record' },
  { href: '#studio', label: 'Studio' },
  { href: '#features', label: 'Skills & MCP' },
  { href: '#faq', label: 'FAQ' }
];

export const TOUR = [
  { label: 'Assign', title: 'Describe the ticket in plain language', body: 'Pick the repository, say what should change, and choose what done means: a pull request, a deploy to staging or a local patch. Then press Assign.', img: '/assets/assign.webp', w: 1600, h: 900, alt: 'Assign task dialog with the ticket text and the Deliver to staging option selected' },
  { label: 'Acceptance', title: 'Criteria before code', body: 'An analyst agent reads the ticket and the repository, then writes observable acceptance criteria. When your answer would change what ships, Specwing asks once and can save it as a repository rule.', img: '/assets/decision.webp', w: 1600, h: 794, alt: 'Task view asking how a sold-out size should appear, above the acceptance criteria' },
  { label: 'Repair', title: 'Real checks, automatic repair', body: 'Work happens in an isolated Git worktree. Your repository’s own checks run, including real browser flows. When one fails, the failure and its evidence go back to the agent for another round.', img: '/assets/repair.webp', w: 1600, h: 900, alt: 'Task repairing: one criterion passed, one failed, with the code diff alongside' },
  { label: 'Deliver', title: 'Proof you can paste into the PR', body: 'Every criterion links to the check, screenshot and revision that verified it. Copy the acceptance record into your pull request as GitHub Markdown.', img: '/assets/delivered.webp', w: 1600, h: 800, alt: 'Delivered task with 4 of 4 criteria verified at revision ef63752' },
  { label: 'Studio', title: 'See who is doing what', body: 'Agents sit in their role’s room, from Planning and Build to QA and Shipping. Live work shows each job, and a question mark appears when a task needs you.', img: '/assets/studio.webp', w: 1440, h: 900, alt: 'Studio pixel office with agents at desks and a live work panel' },
  { label: 'Dashboard', title: 'Usage you can account for', body: 'Tokens, cache reads, spend and runs over the last 14 days, by agent, provider, model and repository, next to task and job status.', img: '/assets/dashboard.webp', w: 1440, h: 1000, alt: 'Dashboard with token, spend and run totals and a tokens-per-day chart' }
];

export const CRITERIA = [
  { id: 'AC-1', text: 'When Black / M has zero stock, that size cannot be selected for Black', evidence: 'browser check · screenshot' },
  { id: 'AC-2', text: 'Changing the color to White makes its in-stock size M selectable', evidence: 'interaction trace · screenshot' },
  { id: 'AC-3', text: 'A cart opened before the final unit sold does not accept an unavailable size', evidence: 'cart check' },
  { id: 'AC-4', text: 'Switching colors keeps the size picker working', evidence: 'browser check · staging' }
];

export const PRINCIPLES = [
  { icon: 'shield', title: 'The runner decides, not the model', body: 'Model output proposes work. Whether a check passed or a pull request exists comes only from the system that did it.' },
  { icon: 'branch', title: 'Checks come from the base revision', body: 'The check list is read from the commit the task started on. If an agent edits it, or your CI workflows, the edit is reverted.' },
  { icon: 'browser', title: 'Real browser flows', body: 'Agents describe flows step by step: open, click, expect, screenshot. The runner plays them against the candidate’s own build in Edge or Chrome.' }
] as const;

export const ROOMS = [
  { name: 'Planning', color: '#8B7CF6' },
  { name: 'Build', color: '#E8AD59' },
  { name: 'QA lab', color: '#9AA4B2' },
  { name: 'Review', color: '#D9708F' },
  { name: 'Shipping', color: '#E59A5B' },
  { name: 'Lounge', color: '#4CC3A6' }
];

export const QUICK_ACTIONS = ['Fix a bug', 'Build a UI feature', 'Design a screen', 'Make a short video', 'Add tests', 'Security audit', 'Refactor', 'Build an MCP server'];

export const PROVIDERS = ['Claude Code', 'Codex', 'Google Antigravity CLI'];

export const COMPARE = [
  { q: 'What does done mean?', a: 'Whatever the summary says', b: 'Observable acceptance criteria, written first' },
  { q: 'Who decides a check passed?', a: 'The model, reporting on itself', b: 'The runner that ran the check' },
  { q: 'Where does the work happen?', a: 'Often your working copy', b: 'An isolated Git worktree per task' },
  { q: 'What happens when a check fails?', a: 'You notice and prompt again', b: 'Automatic repair rounds with the evidence' },
  { q: 'Can it weaken the tests?', a: 'It can edit them', b: 'Edits to checks and CI are reverted' },
  { q: 'What do you get back?', a: 'A diff', b: 'A diff plus an acceptance record' }
];

export const FAQ = [
  { q: 'Which platforms does Specwing run on?', a: 'The beta runs on Windows 11 x64 with Git for Windows on your PATH. Microsoft Edge or Google Chrome runs the browser checks headless; Edge ships with Windows.' },
  { q: 'Which coding agents can I use?', a: 'Claude Code, Codex and Google Antigravity CLI. A bundled demo fixture lets you try the whole flow offline before you connect one.' },
  { q: 'Will it touch my working copy or branches?', a: 'Each task and job works in its own Git worktree on a specwing branch. Discarding a job removes its worktree and branch. Your folder and your own branches are never deleted.' },
  { q: 'Can I limit what an agent is allowed to do?', a: 'Yes. Each agent has permissions for reading, editing, deleting, running commands, web access, MCP tools, checks, review and reports. Specwing enforces them per run, and restores files deleted without permission before committing.' },
  { q: 'How do skills and MCP servers reach the agents?', a: 'Claude Code gets skills in the worktree and MCP servers through a per-run config. Codex gets them as config overrides. Injected skill folders are removed before anything is committed.' },
  { q: 'Where do the token and cost numbers come from?', a: 'From what Claude Code and Codex report for each run. Specwing does not estimate them.' }
];

export const WING_PATH =
  'M0 73.5C11.2 53.5 29.4 35.1 53.6 24.5C63.5 20.1 76.1 15.7 120 0L102.2 26.2C82.1 32.5 61.1 38.4 47.1 44.3C33.6 50 22.1 58 13.1 68C24.9 59.2 38.7 51.4 54.7 45.6C66.8 41.2 82.6 37.1 112.5 30.5L96.2 50.2C80.4 53.2 65.8 55.2 51.2 58.4C38.2 61.2 25.9 66.7 15.6 74.5C29.5 67.8 46.7 62.7 64.4 60.4L109.8 55.3L84.4 77.9L29.9 78.1L22.2 87.8H4.3Q0 87.8 0 83.4Z';

export const ROUTE =
  'M40 300 C160 300 230 250 330 230 C430 210 500 160 600 155 C700 150 760 128 860 120 C960 112 1060 80 1160 60';
