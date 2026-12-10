// The role catalog: every kind of agent Specwing can hire, grouped into departments.
// Shared by the coordinator (templates, permission checks, migrations) and the renderer
// (labels, colors, Studio rooms, hiring). No Node imports: this file is bundled into the renderer.

export type BuiltinRoleId =
  // ticket pipeline (acceptance → plan → build → verify → review → report)
  | 'analyst' | 'project_manager' | 'developer' | 'qa' | 'reviewer' | 'reporter'
  // studio roles: independent jobs, hand-offs and creative work
  | 'designer' | 'graphic' | 'motion' | 'writer' | 'data' | 'devops'
  // the office manager: talks to the owner and routes work to the team
  | 'manager';

/** Built-in roles plus any role the owner defines (see applyCatalog in shared/office.ts). */
export type RoleId = BuiltinRoleId | (string & {});
export type DepartmentId = 'office' | 'product' | 'engineering' | 'quality' | 'creative' | 'growth' | 'platform' | (string & {});

export interface RoleDef {
  id: RoleId;
  label: string;
  title: string; // default job title on the name tag
  department: DepartmentId;
  color: string;
  pipeline: boolean; // has a fixed step in the ticket pipeline
  instructions: string;
  operations: string[]; // default permissions when hired
  skills: string[]; // default loadout (catalog skill ids; ignored until installed)
  mcp: string[];
  names: string[]; // suggested first names when a squad is hired
  blurb: string; // one line for the hiring UI
  keywords?: string[]; // words in a request that point at this role (manager routing)
  custom?: boolean; // defined by the owner
  hidden?: boolean; // not offered when hiring
}

export interface DepartmentDef { id: DepartmentId; label: string; blurb: string; color: string; custom?: boolean; hidden?: boolean }

export const DEPARTMENTS: DepartmentDef[] = [
  { id: 'office', label: 'Front desk', blurb: 'The manager who routes your requests to the team.', color: '#4C6FFF' },
  { id: 'product', label: 'Product', blurb: 'Turn ideas into acceptance criteria and plans.', color: '#a78bfa' },
  { id: 'engineering', label: 'Engineering', blurb: 'Build, fix and refactor code.', color: '#60a5fa' },
  { id: 'quality', label: 'Quality', blurb: 'Prove it works and keep the bar high.', color: '#4cc38a' },
  { id: 'creative', label: 'Creative', blurb: 'UI/UX, brand, graphics, motion and video.', color: '#f472b6' },
  { id: 'growth', label: 'Content & data', blurb: 'Copy, docs, launch content and analysis.', color: '#2dd4bf' },
  { id: 'platform', label: 'Platform', blurb: 'CI, releases, infrastructure and delivery.', color: '#94a3b8' },
];

const READ = ['read', 'network', 'mcp'];
const BUILD = ['read', 'write', 'delete', 'run_commands', 'network', 'mcp', 'run_checks'];

export const ROLE_DEFS: RoleDef[] = [
  {
    id: 'analyst', label: 'Business Analyst', title: 'BA', department: 'product', color: '#a78bfa', pipeline: true,
    instructions:
      'Read the ticket and the repository. Write a short list of observable behaviors with stable IDs (AC-1, AC-2, …) and the evidence that would prove each. Resolve technical details from code. Ask at most one question, only when the answer changes what ships.',
    operations: ['read', 'network', 'mcp'], skills: [], mcp: [], names: ['Ava', 'Liam'], blurb: 'Writes acceptance criteria from a ticket.',
  },
  {
    id: 'project_manager', label: 'Project Manager', title: 'PM', department: 'product', color: '#3cc7b4', pipeline: true,
    instructions: 'Choose the smallest set of workers and steps needed for this ticket. Keep the plan with the ticket. Hand design, copy and video work to the creative studio when the ticket needs it.',
    operations: ['read', 'network', 'mcp'], skills: [], mcp: [], names: ['Noah', 'Mia'], blurb: 'Plans the work and routes it to the right people.',
  },
  {
    id: 'developer', label: 'Developer', title: 'Developer', department: 'engineering', color: '#4C6FFF', pipeline: true,
    instructions:
      'Make the smallest task-specific change that satisfies the acceptance list. Follow project conventions. Add or update tests. Do not edit specwing.json or CI workflows.',
    operations: BUILD, skills: [], mcp: [], names: ['Leo', 'Ethan', 'Chloe'], blurb: 'Implements features and fixes in its own worktree.',
  },
  {
    id: 'qa', label: 'QA Engineer', title: 'QA', department: 'quality', color: '#4cc38a', pipeline: true,
    instructions:
      'Make sure every acceptance criterion has evidence at the candidate revision: tests, and browser flows in tests/e2e/*.flow.json for anything a user sees.',
    operations: BUILD, skills: ['webapp-testing'], mcp: ['playwright'], names: ['Iris', 'Owen'], blurb: 'Adds tests and browser flows as evidence.',
  },
  {
    id: 'reviewer', label: 'Code Reviewer', title: 'Reviewer', department: 'quality', color: '#e879a6', pipeline: true,
    instructions:
      'Review the diff against the original ticket, acceptance list, tests and code conventions. Report only actionable findings tied to a file and line. Say "No blocking findings" when there are none.',
    operations: ['read', 'review', 'network', 'mcp'], skills: [], mcp: [], names: ['Quinn', 'Grace'], blurb: 'Finds real problems in the diff, with file and line.',
  },
  {
    id: 'reporter', label: 'Delivery Reporter', title: 'Reporter', department: 'platform', color: '#5bc0eb', pipeline: true,
    instructions: 'Summarize what changed, how it was verified, what remains open and the next action, using only stored evidence.',
    operations: ['read', 'report'], skills: [], mcp: [], names: ['Sam', 'Nora'], blurb: 'Writes the delivery report from stored evidence.',
  },
  // ---------------------------------------------------------------- studio roles
  {
    id: 'designer', label: 'UI/UX Designer', title: 'Product designer', department: 'creative', color: '#f472b6', pipeline: false,
    instructions:
      'You design product UI. Start from the user goal and the existing design system. Produce working, accessible screens in code (not mockups that cannot run), cover empty, loading and error states, and save a screenshot of every state in design-output/. Explain the direction in three sentences.',
    operations: BUILD, skills: ['frontend-design', 'theme-factory'], mcp: ['playwright'], names: ['Zoe', 'Lucas'], blurb: 'Designs screens and flows as working, screenshotted UI.',
  },
  {
    id: 'graphic', label: 'Brand & Graphic Designer', title: 'Graphic designer', department: 'creative', color: '#fb923c', pipeline: false,
    instructions:
      'You make brand and marketing visuals: logos, social images, posters, banners and icon sets. Follow the brand kit in the repository when one exists. Export finished files (SVG and PNG at 1x and 2x) to design-output/ and list each file with its size and purpose.',
    operations: BUILD, skills: ['canvas-design', 'brand-guidelines', 'algorithmic-art'], mcp: [], names: ['Ruby', 'Felix'], blurb: 'Logos, social images, posters and icon sets.',
  },
  {
    id: 'motion', label: 'Motion & Video Producer', title: 'Motion designer', department: 'creative', color: '#facc15', pipeline: false,
    instructions:
      'You make animation and video in code: Remotion or HTML/CSS animation, rendered locally with ffmpeg. Write a short script and shot list first, keep a 9:16 and a 16:9 version when the brief does not say, and render the final files to video-output/. Report duration, resolution and the render command.',
    operations: BUILD, skills: ['cartoon-3d-short', 'slack-gif-creator'], mcp: [], names: ['Max', 'Luna'], blurb: 'Product videos, explainers, shorts and animated GIFs.',
  },
  {
    id: 'writer', label: 'Content Writer', title: 'Writer', department: 'growth', color: '#2dd4bf', pipeline: false,
    instructions:
      'You write product copy, docs, release notes, landing pages and social posts. Match the existing voice of the repository. Keep claims to what the product actually does. Put drafts in Markdown next to where they will be used.',
    operations: ['read', 'write', 'network', 'mcp'], skills: ['doc-coauthoring', 'internal-comms'], mcp: ['fetch'], names: ['Ella', 'Henry'], blurb: 'Landing copy, docs, release notes and posts.',
  },
  {
    id: 'data', label: 'Data Analyst', title: 'Data analyst', department: 'growth', color: '#60a5fa', pipeline: false,
    instructions:
      'You answer questions with data. Find the data in the repository or the files given, compute with code (never estimate in prose), and deliver a short finding with a chart image and the script that produced it in analysis/.',
    operations: BUILD, skills: ['xlsx'], mcp: [], names: ['Ivy', 'Oscar'], blurb: 'Analysis, charts and spreadsheet reports.',
  },
  {
    id: 'devops', label: 'DevOps Engineer', title: 'DevOps', department: 'platform', color: '#94a3b8', pipeline: false,
    instructions:
      'You own builds, CI, packaging and deployment. Make the smallest change, keep secrets out of files, and prove a build or workflow change by running it locally when possible.',
    operations: BUILD, skills: [], mcp: ['context7'], names: ['Kai', 'Jack'], blurb: 'CI pipelines, builds, packaging and releases.',
  },
];

ROLE_DEFS.push({
  id: 'manager', label: 'Studio Manager', title: 'Studio manager', department: 'office', color: '#4C6FFF', pipeline: false,
  instructions:
    'You are the studio manager. The owner talks to you in plain language. Understand what they want, split it into independent pieces of work, hand each piece to the best-suited team member with a self-contained brief, and bring back only the decisions that need the owner. Never do the work yourself.',
  operations: ['read', 'network', 'mcp'], skills: [], mcp: [], names: ['Wing'], blurb: 'Talks to you, routes work to the team, brings back only decisions.',
});

export const ROLE_BY_ID: Record<RoleId, RoleDef> = Object.fromEntries(ROLE_DEFS.map((r) => [r.id, r])) as Record<RoleId, RoleDef>;
export const ROLE_IDS = ROLE_DEFS.map((r) => r.id);
/** Pristine built-ins, so owner customizations can be re-applied or reset. */
export const BUILTIN_ROLES: RoleDef[] = ROLE_DEFS.map((r) => ({ ...r, operations: [...r.operations], skills: [...r.skills], mcp: [...r.mcp], names: [...r.names] }));
export const BUILTIN_DEPARTMENTS: DepartmentDef[] = DEPARTMENTS.map((d) => ({ ...d }));
export const PIPELINE_ROLES = ROLE_DEFS.filter((r) => r.pipeline).map((r) => r.id);
export const isRoleId = (v: unknown): v is RoleId => typeof v === 'string' && v in ROLE_BY_ID;

/** Ready-made teams that can be hired in one click. */
export interface Squad {
  id: string;
  label: string;
  blurb: string;
  roles: RoleId[];
}

export const SQUADS: Squad[] = [
  { id: 'product', label: 'Product squad', blurb: 'BA, PM, developer, QA, reviewer and reporter — the full ticket-to-PR pipeline.', roles: ['analyst', 'project_manager', 'developer', 'qa', 'reviewer', 'reporter'] },
  { id: 'creative', label: 'Creative studio', blurb: 'UI/UX designer, brand designer, motion producer and writer.', roles: ['designer', 'graphic', 'motion', 'writer'] },
  { id: 'launch', label: 'Launch team', blurb: 'Everything for a release: landing page, video, copy and the numbers.', roles: ['designer', 'motion', 'writer', 'data', 'developer'] },
  { id: 'platform', label: 'Platform crew', blurb: 'DevOps, developer and reviewer for CI, builds and releases.', roles: ['devops', 'developer', 'reviewer'] },
];
