// Curated skills, MCP server presets and quick actions.
// Shared by the coordinator (install sources, run wiring) and the renderer (cards, dialogs).
// No Node imports here: this file is bundled into the renderer too.

export interface CatalogSkill {
  id: string; // folder name once installed (matches SKILL.md "name")
  name: string;
  description: string;
  repo: string; // https git URL
  path: string | null; // sub-folder inside the repo, or null for the repo root
  tags: string[];
  requires?: string; // extra software the skill expects on this machine
  license: string;
}

const ANTHROPIC = 'https://github.com/anthropics/skills.git';

export const SKILL_CATALOG: CatalogSkill[] = [
  { id: 'frontend-design', name: 'Frontend design', repo: ANTHROPIC, path: 'skills/frontend-design', tags: ['design', 'frontend'], license: 'Apache-2.0',
    description: 'Distinctive, intentional visual design for new UI: aesthetic direction, typography and layout that avoid templated defaults.' },
  { id: 'webapp-testing', name: 'Web app testing (Playwright)', repo: ANTHROPIC, path: 'skills/webapp-testing', tags: ['testing', 'playwright', 'frontend'], license: 'Apache-2.0',
    description: 'Drive a local web app with Playwright: verify behavior, debug UI, capture screenshots and read browser logs.', requires: 'Python 3 with playwright' },
  { id: 'canvas-design', name: 'Canvas design', repo: ANTHROPIC, path: 'skills/canvas-design', tags: ['design', 'image'], license: 'Apache-2.0',
    description: 'Posters, artwork and static visuals as PNG or PDF, guided by a written design philosophy.' },
  { id: 'theme-factory', name: 'Theme factory', repo: ANTHROPIC, path: 'skills/theme-factory', tags: ['design'], license: 'Apache-2.0',
    description: 'Ten ready color and type themes to apply to pages, slides and reports, or generate a new one.' },
  { id: 'web-artifacts-builder', name: 'Web artifacts builder', repo: ANTHROPIC, path: 'skills/web-artifacts-builder', tags: ['frontend'], license: 'Apache-2.0',
    description: 'Multi-component HTML apps with React, Tailwind CSS and shadcn/ui, bundled into a single file.' },
  { id: 'algorithmic-art', name: 'Algorithmic art', repo: ANTHROPIC, path: 'skills/algorithmic-art', tags: ['design', 'image'], license: 'Apache-2.0',
    description: 'Generative art with p5.js: seeded randomness, flow fields and interactive parameters.' },
  { id: 'mcp-builder', name: 'MCP server builder', repo: ANTHROPIC, path: 'skills/mcp-builder', tags: ['backend', 'mcp'], license: 'Apache-2.0',
    description: 'Design and build high-quality MCP servers that connect agents to external APIs and services.' },
  { id: 'doc-coauthoring', name: 'Doc co-authoring', repo: ANTHROPIC, path: 'skills/doc-coauthoring', tags: ['docs'], license: 'Apache-2.0',
    description: 'A structured workflow for writing documentation, proposals and specs together.' },
  { id: 'skill-creator', name: 'Skill creator', repo: ANTHROPIC, path: 'skills/skill-creator', tags: ['meta'], license: 'Apache-2.0',
    description: 'Create, test and improve new skills for your team.' },
  { id: 'pdf', name: 'PDF', repo: ANTHROPIC, path: 'skills/pdf', tags: ['docs'], license: 'Apache-2.0',
    description: 'Read, create, merge and fill PDF files.' },
  { id: 'pptx', name: 'PowerPoint', repo: ANTHROPIC, path: 'skills/pptx', tags: ['docs'], license: 'Apache-2.0',
    description: 'Create and edit .pptx presentations.' },
  { id: 'cartoon-3d-short', name: 'Animated shorts (cartoon 3D)', repo: 'https://github.com/mromidev/claude-animated-shorts.git', path: null, tags: ['video'], license: 'MIT',
    description: '55–70 s vertical story shorts: 2D cartoon characters in a 3D world, rendered locally with three.js inside Remotion, with narration, SFX and music.',
    requires: 'Node, Remotion with @remotion/three, Python 3 and ffmpeg. Set REMOTION_TMP to a large drive (each bundle copies ~1.3 GB).' },
];

export interface McpPreset {
  id: string;
  label: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  description: string;
  requires: string;
}

export const MCP_PRESETS: McpPreset[] = [
  { id: 'playwright', label: 'Playwright', command: 'npx', args: ['@playwright/mcp@latest'], env: {},
    description: 'Real browser automation: open pages, click, type, read the accessibility snapshot and take screenshots.', requires: 'Node.js (npx)' },
  { id: 'chrome-devtools', label: 'Chrome DevTools', command: 'npx', args: ['chrome-devtools-mcp@latest'], env: {},
    description: 'Inspect a live Chrome: console, network, performance traces and DOM.', requires: 'Node.js (npx) and Chrome' },
  { id: 'context7', label: 'Context7 docs', command: 'npx', args: ['-y', '@upstash/context7-mcp'], env: {},
    description: 'Up-to-date library documentation and code examples pulled into the prompt.', requires: 'Node.js (npx), network access' },
  { id: 'sequential-thinking', label: 'Sequential thinking', command: 'npx', args: ['-y', '@modelcontextprotocol/server-sequential-thinking'], env: {},
    description: 'A scratchpad tool for breaking hard problems into revisable steps.', requires: 'Node.js (npx)' },
  { id: 'fetch', label: 'Fetch', command: 'uvx', args: ['mcp-server-fetch'], env: {},
    description: 'Fetch a URL and convert the page to Markdown.', requires: 'Python uv (uvx)' },
];

export type QuickActionMode = 'task' | 'job';

export interface QuickAction {
  id: string;
  title: string;
  subtitle: string;
  icon: string; // renderer icon name
  mode: QuickActionMode; // task = full acceptance pipeline; job = direct agent job
  role: 'developer' | 'reviewer' | 'qa' | 'analyst';
  readonly?: boolean; // job runs read-only in the repository
  skills: string[];
  mcp: string[];
  target?: 'pull_request' | 'local_patch' | 'staging';
  template: string;
  note?: string;
}

export const QUICK_ACTIONS: QuickAction[] = [
  { id: 'fix-bug', title: 'Fix a bug', subtitle: 'Reproduce, fix, add a regression test', icon: 'bug', mode: 'task', role: 'developer',
    skills: ['webapp-testing'], mcp: ['playwright'],
    template: 'Bug: \nExpected: \nSteps to reproduce:\n1. \n\nAdd a regression test that fails before the fix and passes after it.' },
  { id: 'frontend', title: 'Build UI feature', subtitle: 'Frontend change with browser checks', icon: 'layout', mode: 'task', role: 'developer',
    skills: ['frontend-design', 'webapp-testing'], mcp: ['playwright'],
    template: 'Build: \nWhere it appears: \nStates to handle (empty, loading, error): \nMust stay accessible with keyboard and screen readers.' },
  { id: 'design', title: 'Design a screen', subtitle: 'Explore a visual direction in code', icon: 'palette', mode: 'job', role: 'developer',
    skills: ['frontend-design', 'theme-factory', 'canvas-design'], mcp: ['playwright'],
    template: 'Design a new version of: \nAudience and mood: \nKeep: \nDeliver a working page plus a screenshot of each state in design-output/.' },
  { id: 'short-video', title: 'Make a short video', subtitle: 'Animated 55–70 s vertical story', icon: 'film', mode: 'job', role: 'developer',
    skills: ['cartoon-3d-short'], mcp: [],
    template: 'Use the cartoon short skill and make a short about: \nTone: \nLanguage of the narration: ',
    note: 'Needs Remotion with @remotion/three, Node, Python 3 and ffmpeg on this computer. Rendering takes a while.' },
  { id: 'tests', title: 'Add tests', subtitle: 'Raise coverage for one area', icon: 'flask', mode: 'task', role: 'qa',
    skills: ['webapp-testing'], mcp: [],
    template: 'Add tests for: \nCover the happy path, edge cases and one failure path. Do not change behavior.' },
  { id: 'refactor', title: 'Refactor safely', subtitle: 'Same behavior, cleaner code', icon: 'refresh', mode: 'task', role: 'developer',
    skills: [], mcp: [],
    template: 'Refactor: \nGoal: \nBehavior must stay identical; existing tests must keep passing.' },
  { id: 'review', title: 'Review code', subtitle: 'Read-only findings with file and line', icon: 'eye', mode: 'job', role: 'reviewer', readonly: true,
    skills: [], mcp: [],
    template: 'Review: \nFocus on correctness, security and maintainability. Report findings as file:line — problem — suggested fix.' },
  { id: 'security', title: 'Security audit', subtitle: 'Read-only scan for risky code', icon: 'shield', mode: 'job', role: 'reviewer', readonly: true,
    skills: [], mcp: [],
    template: 'Audit this repository for security problems: injection, secrets in code, unsafe deserialization, auth gaps and vulnerable dependencies. Rank findings by severity.' },
  { id: 'docs', title: 'Write docs', subtitle: 'README, guides or API docs', icon: 'book', mode: 'job', role: 'developer',
    skills: ['doc-coauthoring'], mcp: [],
    template: 'Write documentation for: \nAudience: \nInclude setup, usage examples and troubleshooting.' },
  { id: 'browser-check', title: 'Explore in a browser', subtitle: 'Click through the app, report issues', icon: 'globe', mode: 'job', role: 'qa',
    skills: ['webapp-testing'], mcp: ['playwright'],
    template: 'Start the app, open it in a browser and walk through: \nReport broken flows with screenshots, then add tests/e2e/*.flow.json for the important paths.' },
  { id: 'mcp-server', title: 'Build an MCP server', subtitle: 'Connect agents to an API', icon: 'plug', mode: 'job', role: 'developer',
    skills: ['mcp-builder'], mcp: ['context7'],
    template: 'Build an MCP server for: \nTools it should expose: \nLanguage: TypeScript' },
];
