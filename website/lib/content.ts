export const NAV = [
  { href: '/#how', label: 'How it works' },
  { href: '/#tour', label: 'Product' },
  { href: '/#customize', label: 'Customize' },
  { href: '/#proof', label: 'Proof' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/changelog', label: 'Changelog' }
];

export const STEPS = [
  { title: 'Tell Wing what you need', body: 'One message in your own words: a launch video, a pricing page, a bug fix, a report. No tickets, no forms.' },
  { title: 'Wing hands it out', body: 'Your studio manager splits the request and sends each piece to the right teammate. You watch the envelopes land on their desks.' },
  { title: 'The team works side by side', body: 'Desks light up while people work. Everyone works on their own copy of your folder, so nothing changes until you say so.' },
  { title: 'Only decisions reach you', body: 'Questions, approvals and finished work collect on the Needs you board. Review it, keep it or send it back.' }
];

export const TOUR = [
  { label: 'Talk to Wing', title: 'One conversation runs the whole studio', body: 'Ask for what you want the way you would ask a colleague. Wing replies, shows exactly who got which piece, and asks you only when an answer would change the result.', img: '/assets/app-chat.webp', w: 1600, h: 1000, alt: 'Chat with Wing, the studio manager, handing a launch request to Max, Ruby, Ella, Ethan and Iris' },
  { label: 'Studio', title: 'See your whole team at work', body: 'An isometric office with a desk for every member and a room for every department. A card floats over each department with who is working and what on, and a red badge shows what waits for you.', img: '/assets/app-studio.webp', w: 1600, h: 1000, alt: 'Specwing Studio: an isometric office with Creative, Engineering, Quality, Content and Platform rooms around the manager’s glass office' },
  { label: 'Tasks', title: 'Every piece of work, by where it stands', body: 'Working on it, waiting on you, done or stopped. Filter by teammate, open any card for the brief, the result, the changed files and the full work log.', img: '/assets/app-tasks.webp', w: 1600, h: 1000, alt: 'Task board with Working, Waiting on you, Done and Stopped columns' },
  { label: 'Hire', title: 'Build the team you need', body: 'Hire in four steps: who, the job, their access and a face. Pick a ready role or describe a new one, from TikTok editor to menu photographer.', img: '/assets/app-hire.webp', w: 1600, h: 1000, alt: 'Hire wizard showing departments and roles, with an option to describe a new role' },
  { label: 'Customize', title: 'Shaped around your kind of work', body: 'Define your own use cases, departments, roles and house rules. The studio, the hiring screen and the manager’s routing all follow.', img: '/assets/app-customize.webp', w: 1600, h: 1000, alt: 'Customize studio page editing the Motion & Video Producer role' },
  { label: 'Proof', title: 'Code that arrives with its receipts', body: 'For software work, the ticket pipeline agrees on done first, builds in its own worktree, runs your real checks, repairs what fails and links every criterion to its evidence.', img: '/assets/delivered.webp', w: 1600, h: 800, alt: 'Delivered task with 4 of 4 criteria verified at revision ef63752' }
];

export const CASES = [
  { name: 'Software product', team: ['Analyst', 'Developer', 'QA', 'Reviewer', 'Designer'] },
  { name: 'Creative studio', team: ['UI/UX', 'Brand', 'Motion & video', 'Writer'] },
  { name: 'Marketing & content', team: ['Writer', 'Brand', 'Motion & video', 'Data'] },
  { name: 'Data & research', team: ['Data analyst', 'Writer', 'Developer'] },
  { name: 'Your own', team: ['Any role you describe'] }
];

export const CUSTOMIZE = [
  { title: 'Use cases', body: 'A kind of work and the team it starts with. Add “Restaurant marketing” or “Mobile app” and setup suggests the right people.' },
  { title: 'Departments', body: 'Name the rooms, pick their colors and hide the ones you do not need. Each one gets its own area and name plate on the floor.' },
  { title: 'Roles', body: 'Rewrite any brief, set default access and skills, or create a role from scratch. Add the words that should send work its way, in any language.' },
  { title: 'House rules', body: 'Tell the manager how you work: who goes first, what needs your approval, how to reply. Wing follows them on every request.' }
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
  { name: 'Product', color: '#a78bfa' },
  { name: 'Engineering', color: '#60a5fa' },
  { name: 'Quality', color: '#4cc38a' },
  { name: 'Creative', color: '#f472b6' },
  { name: 'Content & data', color: '#2dd4bf' },
  { name: 'Platform', color: '#94a3b8' },
  { name: 'Your own', color: '#E8AD59' }
];

export const QUICK_ACTIONS = ['Fix a bug', 'Build a UI feature', 'Design a screen', 'Make a short video', 'Add tests', 'Security audit', 'Refactor', 'Build an MCP server'];

export const PROVIDERS = ['Claude Code', 'Codex', 'Gemini CLI', 'Google Antigravity CLI', 'GitHub Copilot CLI', 'Cursor Agent', 'OpenCode', 'Aider'];

export const COMPARE = [
  { q: 'How many things at once?', a: 'One chat, one task at a time', b: 'A whole team working in parallel' },
  { q: 'Who decides who does what?', a: 'You, every time', b: 'Wing, following your house rules' },
  { q: 'Where does the work happen?', a: 'Often your working copy', b: 'Each member’s own copy and branch' },
  { q: 'What reaches you?', a: 'Everything, as it scrolls by', b: 'Only questions, approvals and finished work' },
  { q: 'Who decides a check passed?', a: 'The model, grading itself', b: 'The runner that actually ran it' },
  { q: 'What do you get back?', a: 'A reply and a promise', b: 'Files to review, with proof for code' }
];

export const FAQ = [
  { q: 'What is Specwing Studio?', a: 'A desktop app that gives you an office of AI agents. You talk to one manager, Wing, who splits your request and hands each piece to the right teammate: designers, developers, writers, video producers or roles you define yourself.' },
  { q: 'Is it only for code?', a: 'No. Teammates make designs, posters, videos, copy, reports and spreadsheets as well as code. For software changes, the ticket pipeline adds acceptance criteria, real checks and an acceptance record.' },
  { q: 'Can I set it up for my kind of work?', a: 'Yes. Customize studio lets you define your own use cases, departments, roles and house rules for the manager. You can also describe a brand-new role while hiring.' },
  { q: 'Which platforms does Specwing run on?', a: 'The beta runs on Windows 11 x64 with Git for Windows on your PATH. Microsoft Edge or Google Chrome runs the browser checks headless; Edge ships with Windows.' },
  { q: 'Which AI agents can I use?', a: 'Claude Code, Codex, Gemini CLI and Google Antigravity CLI, plus GitHub Copilot CLI, Cursor Agent, OpenCode, Aider and more, signed in with your own plan or API key. A demo mode lets you try the studio offline first.' },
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
    version: '0.3.0', date: '2026-12-11', title: 'Website polish',
    items: [
      'The headline and section titles no longer cut off the bottom of letters like g and p.',
      'On phones, the top bar keeps the theme switch, Download and menu together, and Download turns into an icon on small screens so nothing overflows.',
      'The top bar turns more solid as you scroll, so the page no longer shows through it.',
      'Comparison tables on the home and pricing pages become easy-to-read cards on phones instead of scrolling sideways.',
      'The “2 months free” label on the pricing switch is readable when Yearly is selected.',
      'Download buttons point to the newest installer that is published, so they no longer lead to a missing file.'
    ]
  },
  {
    version: '0.2.0', date: '2026-12-10', title: 'Specwing Studio',
    items: [
      'Specwing becomes Specwing Studio: one manager and a whole AI team for any kind of work, not only code.',
      'Wing, the studio manager: say what you need in plain words; Wing splits the request, hands each piece to the right teammate and brings back only what needs you. House rules let you tell Wing how you work.',
      'A new isometric studio with a room per department around the manager’s glass office. Desks light up while people work, a question mark shows when they need you and an envelope flies to the desk for every hand-off. Pan, zoom, light and dark themes.',
      'Needs you board for questions, decisions, failed runs and finished work, with Try again, Review and Looks good. Department filters, numbered choices with the manager’s recommendation marked, and room to write your own answer.',
      'Top bar with Studio, Tasks (Working on it, Waiting on you, Done, Stopped), Pulse (output, cost and time per member) and Chat.',
      'A panel per member: Profile, Access, Messages, Memory (short notes they read before every job) and a live Work session.',
      'Hire wizard in four steps (Who, Job, Role, Finalize), including brand-new roles you describe yourself.',
      'Customize studio: your own use cases and starter teams, departments with names and colors, roles with briefs, default access, skills and routing words in any language.',
      'First-run setup in four steps: workspace, folder (create one, use your own or try the sample), starter team and AI sign-in. Demo mode works offline.',
      'Twelve roles in six departments: the ticket pipeline (analyst, PM, developer, QA, reviewer, reporter) plus UI/UX designer, brand & graphic designer, motion & video producer, writer, data analyst and DevOps.',
      'Sign in inside Specwing to Claude Code (including company SSO), Codex and Gemini CLI, or use an API key; several accounts per vendor.',
      'Agent CLI catalog: GitHub Copilot CLI, Cursor Agent, OpenCode, Qwen Code, Aider, Goose and Amp alongside Claude Code, Codex, Gemini and Antigravity.',
      'New skills and quick actions for video, brand kits, landing copy, data reports and releases.',
      'The window now explains what went wrong instead of staying blank, and tells you when the background service needs a restart.'
    ]
  },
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
