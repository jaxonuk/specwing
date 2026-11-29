// Domain types shared by the coordinator, the Electron main process and the renderer.
// Erasable TypeScript only (no enums, no parameter properties) so Node can run it directly.

export type DeliveryTargetKind = 'pull_request' | 'local_patch' | 'staging';

export type TaskStatus =
  | 'queued'
  | 'reading'
  | 'defining'
  | 'awaiting_decision'
  | 'planning'
  | 'implementing'
  | 'verifying'
  | 'repairing'
  | 'reviewing'
  | 'delivering'
  | 'delivered'
  | 'blocked'
  | 'paused'
  | 'interrupted'
  | 'failed'
  | 'canceled';

export type CriterionResult = 'passed' | 'failed' | 'unverified' | 'accepted_manually';

export type EvidenceKind = 'browser' | 'unit' | 'integration' | 'manual' | 'staging_smoke';

import type { RoleId } from '../shared/roles.ts';
export type { RoleId };

/** Built-in kinds have dedicated adapters; any other id comes from the agent CLI catalog (src/shared/agents.ts). */
export type ProviderKind = 'fixture' | 'codex' | 'claude' | 'gemini' | 'antigravity' | (string & {});

export type ProbeState =
  | 'installed'
  | 'authentication_required'
  | 'verified_live'
  | 'rate_limited'
  | 'unverified'
  | 'not_installed';

export interface Project {
  id: string;
  name: string;
  root: string;
  baseBranch: string;
  remoteUrl: string | null;
  isSample: boolean;
  teamPreset: string | null;
  createdAt: string;
}

export interface Criterion {
  id: string; // stable, e.g. AC-1
  behavior: string;
  evidenceNeeded: string;
  visual: boolean;
  result: CriterionResult;
  evidenceId: string | null;
  checkedRevision: string | null;
  staleReason: string | null;
  manualBy: string | null;
  manualReason: string | null;
}

export interface Task {
  id: string;
  projectId: string;
  title: string;
  brief: string;
  issueUrl: string | null;
  target: DeliveryTargetKind;
  status: TaskStatus;
  baseSha: string | null;
  branch: string | null;
  worktree: string | null;
  candidateSha: string | null;
  repairRounds: number;
  maxRepairRounds: number;
  nextAction: string | null;
  currentOwner: string | null;
  policyVersion: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskEvent {
  seq: number;
  taskId: string;
  at: string;
  kind: string;
  message: string;
  data: Record<string, unknown> | null;
}

export interface Worker {
  id: string;
  name: string;
  role: RoleId;
  instructions: string;
  connectionId: string;
  model: string | null;
  active: boolean;
  archived: boolean;
  operations: string[]; // see PERMISSIONS: read | write | delete | run_commands | network | mcp | run_checks | review | report
  projectScope: string[] | null;
  version: number;
}

export interface ProviderConnection {
  id: string;
  kind: ProviderKind;
  label: string;
  executable: string | null;
  host: string; // e.g. "windows-native" or "wsl:Ubuntu"
  concurrency: number;
  probeState: ProbeState;
  probeDetail: string | null;
  version: string | null;
}

export interface CheckDefinition {
  id: string;
  label: string;
  kind: 'command' | 'browser';
  command?: string[];
  flows?: string; // glob-ish directory for browser flows
  criteria?: string[];
  timeoutMs?: number;
  required: boolean;
}

export interface RepoConfig {
  checks: CheckDefinition[];
  start?: { command: string[]; readyPath: string; revisionPath?: string };
  protectedPaths: string[];
  contextExclude: string[];
  staging?: StagingConfig;
}

export interface StagingConfig {
  kind: 'local' | 'github_workflow';
  environment: string;
  workflow?: string;
  requiredChecks: string[];
  trigger: 'branch' | 'merge';
  smokeFlow: string;
}

export interface CheckRunResult {
  checkId: string;
  revision: string;
  status: 'passed' | 'failed' | 'blocked';
  exitCode: number | null;
  durationMs: number;
  logExcerpt: string;
  logPath: string;
  blockedReason?: string;
  steps?: FlowStepResult[];
}

export interface FlowStepResult {
  flow: string;
  step: number;
  description: string;
  criteria: string[];
  status: 'passed' | 'failed' | 'skipped';
  error?: string;
  screenshot?: string;
}

export interface Decision {
  id: string;
  taskId: string;
  question: string;
  choices: string[];
  answer: string | null;
  saveAsRule: boolean;
  blockedStep: string;
  createdAt: string;
  answeredAt: string | null;
}

export interface ReviewNote {
  id: string;
  taskId: string;
  revision: string;
  file: string;
  hunkHeader: string;
  lineText: string;
  body: string;
  status: 'open' | 'sent' | 'resolved' | 'unanchored';
  createdAt: string;
}

export interface DeliveryReceipt {
  id: string;
  taskId: string;
  kind: DeliveryTargetKind;
  effectKey: string;
  status: 'pending' | 'done' | 'uncertain' | 'failed';
  url: string | null;
  revision: string | null;
  deployedRevision: string | null;
  detail: Record<string, unknown> | null;
}

export interface AssignInput {
  projectId: string;
  brief: string;
  issueUrl?: string | null;
  title?: string | null;
  target: DeliveryTargetKind;
  idempotencyKey: string;
  workerOverrides?: Partial<Record<RoleId, string>>;
  maxRepairRounds?: number;
  skills?: string[]; // extra skills for every role on this task
  mcp?: string[]; // extra MCP servers for every role on this task
  quickAction?: string | null;
}

// ---------------------------------------------------------------- skills, MCP and direct agent jobs

/** A skill folder (SKILL.md + resources) installed into Specwing's library. */
export interface Skill {
  id: string; // folder name inside the library, e.g. "frontend-design"
  name: string; // from SKILL.md frontmatter
  description: string;
  dir: string; // absolute path to the installed folder
  source: string; // git URL (+ #subpath) or "folder:<path>"
  installedAt: string;
  sizeBytes: number;
}

/** A Model Context Protocol server that agents can be given. */
export interface McpServer {
  id: string; // short slug, used as the server name (mcp__<id>__tool)
  label: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  enabled: boolean; // available to agents at all
  preset: string | null;
  description: string;
}

/** Skills and MCP servers given to one agent on every run. */
export interface AgentLoadout {
  skills: string[];
  mcp: string[];
}

export type AgentJobStatus = 'running' | 'done' | 'failed' | 'canceled';

/** A direct, independent job for one agent: no acceptance pipeline, its own worktree. */
export interface AgentJob {
  id: string;
  workerId: string;
  workerName: string;
  projectId: string;
  title: string;
  prompt: string;
  quickAction: string | null;
  mode: 'worktree' | 'readonly';
  skills: string[];
  mcp: string[];
  status: AgentJobStatus;
  cwd: string | null;
  branch: string | null;
  baseSha: string | null;
  headSha: string | null;
  filesChanged: number;
  summary: string | null;
  simulated: boolean;
  logPath: string | null;
  createdAt: string;
  endedAt: string | null;
  usage: { inputTokens?: number; outputTokens?: number; cacheReadTokens?: number; costUsd?: number } | null;
  model: string | null;
}

/** What each agent is doing right now (for the Studio and the terminals). */
export interface AgentActivity {
  state?: 'working' | 'waiting'; // waiting = the task needs the owner (question, block)
  workerId: string;
  kind: 'task' | 'job';
  refId: string; // task or job id
  title: string;
  role: string;
  step: string;
  startedAt: string;
}

/** What an agent is allowed to do. Enforced by the runner, not by the prompt (see coordinator.permissionFlags). */
export const PERMISSIONS: { id: string; label: string; detail: string }[] = [
  { id: 'read', label: 'Read', detail: 'Read the repository and the ticket.' },
  { id: 'write', label: 'Edit files', detail: 'Create and change files in its own worktree.' },
  { id: 'delete', label: 'Delete files', detail: 'Remove files. Without it, deleted files are restored before commit.' },
  { id: 'run_commands', label: 'Run commands', detail: 'Use a shell (tests, builds, installs). Claude Code: Bash tool.' },
  { id: 'network', label: 'Web access', detail: 'Fetch web pages and search. Claude Code: WebFetch / WebSearch.' },
  { id: 'mcp', label: 'MCP tools', detail: 'Use the MCP servers in its loadout or the job.' },
  { id: 'run_checks', label: 'Run checks', detail: 'Write browser flows and tests that the runner executes (QA).' },
  { id: 'review', label: 'Review', detail: 'Review diffs and report findings.' },
  { id: 'report', label: 'Report', detail: 'Write delivery reports.' },
];

/** Access presets offered when hiring or editing an agent. */
export const ACCESS_PRESETS: { id: string; label: string; ops: string[] }[] = [
  { id: 'viewer', label: 'Viewer', ops: ['read', 'network', 'mcp'] },
  { id: 'reviewer', label: 'Reviewer', ops: ['read', 'review', 'network', 'mcp'] },
  { id: 'contributor', label: 'Contributor', ops: ['read', 'write', 'run_commands', 'mcp'] },
  { id: 'maintainer', label: 'Maintainer', ops: ['read', 'write', 'delete', 'run_commands', 'network', 'mcp', 'run_checks'] },
  { id: 'admin', label: 'Admin', ops: ['read', 'write', 'delete', 'run_commands', 'network', 'mcp', 'run_checks', 'review', 'report'] },
];

/** How an agent looks and what it is called in the office. */
export interface AgentProfile {
  title: string; // job title shown on the name tag, e.g. "Frontend dev"
  skin: number; // palette index
  hair: number;
  hairStyle: number;
}

/** Who a provider connection is signed in as. Read from the vendor CLI, never from Specwing's own store. */
export interface AccountStatus {
  connectionId: string;
  kind: ProviderKind;
  state: 'signed_in' | 'signed_out' | 'api_key' | 'not_installed' | 'unknown';
  method: string | null; // e.g. "ChatGPT", "Claude subscription", "Google account", "API key"
  account: string | null; // email or masked key, when the vendor reports it
  detail: string;
  canSignIn: boolean;
  canSignOut: boolean;
  apiKey: { supported: boolean; envVar: string | null; saved: boolean };
  checkedAt: string;
}
