export const NAV = [
  { href: '/#tour', label: 'Product' },
  { href: '/#proof', label: 'Proof' },
  { href: '/#studio', label: 'Studio' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/changelog', label: 'Changelog' }
];

export const TOUR = [
  { label: 'Assign', title: 'Say it the way you would to a teammate', body: 'Pick a repository, describe the change in plain words, and decide where it should land: a pull request, a staging deploy or a local patch. One click on Assign and the ticket has an owner.', img: '/assets/assign.webp', w: 1600, h: 900, alt: 'Assign task dialog with the ticket text and the Deliver to staging option selected' },
  { label: 'Acceptance', title: 'Agree on done before a line is written', body: 'An analyst agent reads the ticket and the codebase, then writes acceptance criteria you can observe. If an answer would change what ships, Specwing asks you once and can remember it as a repository rule.', img: '/assets/decision.webp', w: 1600, h: 794, alt: 'Task view asking how a sold-out size should appear, above the acceptance criteria' },
  { label: 'Repair', title: 'Failures become the next instruction', body: 'Work happens in its own Git worktree. Your repository’s checks run, real browser flows included. When something fails, the failure and its evidence go straight back to the agent for another round.', img: '/assets/repair.webp', w: 1600, h: 900, alt: 'Task repairing: one criterion passed, one failed, with the code diff alongside' },
  { label: 'Deliver', title: 'A change that arrives with its receipts', body: 'Every criterion links to the check, the screenshot and the exact revision that satisfied it. Copy the record into the pull request as GitHub Markdown and review the proof, not just the diff.', img: '/assets/delivered.webp', w: 1600, h: 800, alt: 'Delivered task with 4 of 4 criteria verified at revision ef63752' },
  { label: 'Studio', title: 'See your whole team at a glance', body: 'Agents sit in their role’s room, from Planning and Build to QA and Shipping. Live work shows every job in flight, and a question mark appears the moment a task needs you.', img: '/assets/studio.webp', w: 1440, h: 900, alt: 'Studio pixel office with agents at desks and a live work panel' },
  { label: 'Dashboard', title: 'Know what every run cost', body: 'Tokens, cache reads, spend and runs across the last 14 days, broken down by agent, provider, model and repository, beside the status of every task and job.', img: '/assets/dashboard.webp', w: 1440, h: 1000, alt: 'Dashboard with token, spend and run totals and a tokens-per-day chart' }
];

export const CRITERIA = [
  { id: 'AC-1', text: 'When Black / M has zero stock, that size cannot be selected for Black', evidence: 'browser check · screenshot' },
  { id: 'AC-2', text: 'Changing the color to White makes its in-stock size M selectable', evidence: 'interaction trace · screenshot' },
  { id: 'AC-3', text: 'A cart opened before the final unit sold does not accept an unavailable size', evidence: 'cart check' },
  { id: 'AC-4', text: 'Switching colors keeps the size picker working', evidence: 'browser check · staging' }
];

export const PRINCIPLES = [
  { icon: 'shield', title: 'The runner decides, not the model', body: 'A model can claim anything. Whether a check passed, a branch exists or staging serves the right revision is reported only by the system that did the work.' },
  { icon: 'branch', title: 'The goalposts stay put', body: 'Checks are read from the commit the task started on. If an agent edits them, or your CI workflows, the edit is reverted before anything is judged.' },
  { icon: 'browser', title: 'Real browsers, real clicks', body: 'Agents describe flows step by step: open, click, expect, screenshot. The runner plays them in Edge or Chrome against the candidate’s own build.' }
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
  { q: 'What does done mean?', a: 'Whatever the summary says', b: 'Observable acceptance criteria, agreed first' },
  { q: 'Who decides a check passed?', a: 'The model, grading itself', b: 'The runner that actually ran it' },
  { q: 'Where does the work happen?', a: 'Often your working copy', b: 'Its own Git worktree and branch' },
  { q: 'What happens when a check fails?', a: 'You notice, then prompt again', b: 'Automatic repair rounds, evidence attached' },
  { q: 'Can it weaken the tests?', a: 'Nothing stops it', b: 'Edits to checks and CI are reverted' },
  { q: 'What do you get back?', a: 'A diff and a promise', b: 'A diff and an acceptance record' }
];

export const FAQ = [
  { q: 'Which platforms does Specwing run on?', a: 'The beta runs on Windows 11 x64 with Git for Windows on your PATH. Microsoft Edge or Google Chrome runs the browser checks headless; Edge ships with Windows.' },
  { q: 'Which coding agents can I use?', a: 'Claude Code, Codex and Google Antigravity CLI. A bundled demo fixture lets you try the whole flow offline before you connect one.' },
  { q: 'Will it touch my working copy or branches?', a: 'No. Each task and job works in its own Git worktree on a specwing branch. Discarding a job removes its worktree and branch; your folder and your own branches are never deleted.' },
  { q: 'Can I limit what an agent is allowed to do?', a: 'Yes. Each agent has permissions for reading, editing, deleting, running commands, web access, MCP tools, checks, review and reports. Specwing enforces them on every run and restores files deleted without permission before committing.' },
  { q: 'How do skills and MCP servers reach the agents?', a: 'Claude Code gets skills in the worktree and MCP servers through a per-run config. Codex gets them as config overrides. Injected skill folders are removed before anything is committed.' },
  { q: 'Is it free?', a: 'Yes. Every feature is free while Specwing is in beta. Paid plans arrive with version 1.0, and you will see the details on the pricing page well before anything changes.' }
];

/* ---------------- pricing ---------------- */
// Pro and Max prices are planned figures for after the beta. Edit them here.
export const PLANS = [
  {
    id: 'free', name: 'Free', blurb: 'Everything you need to ship your first proven change.',
    monthly: 0, yearly: 0,
    cta: 'Download free', highlight: false,
    features: [
      'Full ticket-to-PR pipeline', 'Acceptance records for every delivery', 'Up to 3 agents', '1 connected repository',
      'Local patch and Local staging delivery', 'Offline demo fixture', 'Community support on GitHub'
    ]
  },
  {
    id: 'pro', name: 'Pro', blurb: 'For developers who hand off real work every day.',
    monthly: 19, yearly: 190,
    cta: 'Start free in beta', highlight: true,
    features: [
      'Everything in Free', 'Unlimited agents and repositories', 'Pull request delivery through GitHub',
      'Studio and direct agent jobs', 'Skills & MCP loadouts per agent', 'Usage dashboard', 'Priority issue triage'
    ]
  },
  {
    id: 'max', name: 'Max', blurb: 'For studios running many tickets in parallel.',
    monthly: 49, yearly: 490,
    cta: 'Start free in beta', highlight: false,
    features: [
      'Everything in Pro', 'Parallel tasks across repositories', 'Shared playbook rules', 'Pilot metrics export',
      'Custom permission presets', 'Early access to new providers', 'Direct support channel'
    ]
  }
] as const;

export const PRICING_FAQ = [
  { q: 'Why is everything free right now?', a: 'Specwing is in beta. We would rather have you ship real tickets with it and tell us what breaks than meter features while the product is still settling.' },
  { q: 'Do I pay for model usage through Specwing?', a: 'No. Specwing drives the coding assistant you already use, such as Claude Code or Codex, with your own sign-in. Model usage is billed by that provider, and the Dashboard shows what each run reported.' },
  { q: 'What happens to my setup when paid plans start?', a: 'Your repositories, agents, rules and history stay where they are: on your machine. If you are above the Free limits, you choose a plan or keep working within them.' },
  { q: 'Is my code sent to Specwing?', a: 'No. Specwing runs on your computer and stores its data under %APPDATA%\\Specwing. Code reaches only the provider CLI you connect, under that provider’s terms.' }
];

/* ---------------- changelog ---------------- */
export const CHANGELOG = [
  {
    version: '0.1.0', date: '2026-11-28', title: 'First public beta',
    items: [
      'Ticket-to-tested-change pipeline: acceptance criteria first, isolated worktree per task, repository checks with real browser flows, automatic repair, delivery as a patch, to Local staging or as a pull request.',
      'Acceptance record for every delivery, exportable as GitHub Markdown.',
      'Studio: a 2D pixel office for your agents (Ctrl+2).',
      'Hire agents with enforced permissions and presets from Viewer to Admin.',
      'Direct agent jobs on their own specwing/job-* branches.',
      'Skills & MCP with per-agent loadouts (Ctrl+3).',
      'Quick actions for common work (Ctrl+Shift+A).',
      'Dashboard for tokens, spend and runs (Ctrl+0).',
      'Project terminal per repository.',
      'Works with Claude Code, Codex and Google Antigravity CLI; offline demo fixture included.'
    ]
  }
];

export const WING_PATH =
  'M0 73.5C11.2 53.5 29.4 35.1 53.6 24.5C63.5 20.1 76.1 15.7 120 0L102.2 26.2C82.1 32.5 61.1 38.4 47.1 44.3C33.6 50 22.1 58 13.1 68C24.9 59.2 38.7 51.4 54.7 45.6C66.8 41.2 82.6 37.1 112.5 30.5L96.2 50.2C80.4 53.2 65.8 55.2 51.2 58.4C38.2 61.2 25.9 66.7 15.6 74.5C29.5 67.8 46.7 62.7 64.4 60.4L109.8 55.3L84.4 77.9L29.9 78.1L22.2 87.8H4.3Q0 87.8 0 83.4Z';

export const ROUTE =
  'M40 300 C160 300 230 250 330 230 C430 210 500 160 600 155 C700 150 760 128 860 120 C960 112 1060 80 1160 60';
