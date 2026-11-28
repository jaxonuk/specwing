// The narrow, typed bridge exposed to the renderer as window.specwing.
// Every method is validated again in the main process.
import type {
  AssignInput, DeliveryTargetKind, Project, ProviderConnection, Task, TaskEvent, Worker, Decision, RoleId,
  Skill, McpServer, AgentLoadout, AgentJob, AgentActivity, AgentProfile,
} from '../core/types.ts';
export { PERMISSIONS, ACCESS_PRESETS } from '../core/types.ts';

export type { AssignInput, DeliveryTargetKind, Project, ProviderConnection, Task, TaskEvent, Worker, Decision, RoleId, Skill, McpServer, AgentLoadout, AgentJob, AgentActivity, AgentProfile };

/** Where a terminal or folder opens: a task worktree, a job worktree or a repository root. */
export type WorkspaceScope = { kind: 'task' | 'job' | 'project'; id: string };

export interface StartJobInput {
  workerId: string;
  projectId: string;
  prompt: string;
  title?: string | null;
  skills?: string[];
  mcp?: string[];
  mode?: 'worktree' | 'readonly';
  quickAction?: string | null;
}

export interface LogChunk {
  taskId: string;
  chunk: string;
  workerId?: string;
  jobId?: string;
  termId?: string;
}

export interface AppSettings {
  defaultTarget?: DeliveryTargetKind;
  defaultRepairRounds?: number;
  systemTerminal?: 'auto' | 'wt' | 'powershell' | 'cmd';
  notifications?: boolean;
}

export interface RecordSummary {
  n: number; passed: number; manual: number; failed: number; unverified: number; checked: number; complete: boolean;
}

export interface Snapshot {
  cursor: number;
  projects: Project[];
  tasks: (Task & { summary: RecordSummary; openDecisions: number })[];
  decisions: Decision[];
  workers: Worker[];
  connections: ProviderConnection[];
  jobs: AgentJob[];
  activity: AgentActivity[];
  loadouts: Record<string, AgentLoadout>;
  profiles: Record<string, AgentProfile>;
}

export interface UsageAgg { input: number; output: number; cache: number; cost: number; costRuns: number; runs: number; live: number; simulated: number; failed: number; ms: number }
export interface Dashboard {
  generatedAt: string;
  totals: UsageAgg;
  byAgent: (UsageAgg & { workerId: string; name: string; role: string | null })[];
  byProvider: (UsageAgg & { provider: string })[];
  byModel: (UsageAgg & { model: string })[];
  byDay: (UsageAgg & { day: string })[];
  byProject: (UsageAgg & { projectId: string; name: string })[];
  tasks: { total: number; byStatus: Record<string, number>; delivered: number; verified: number; medianDeliveryMs: number | null; repairRounds: number };
  jobs: { total: number; byStatus: Record<string, number>; filesChanged: number };
  feed: { at: string; kind: string; text: string; ref: string; title: string | null; job: boolean }[];
}

export interface UiState {
  projectId: string | null;
  taskId: string | null;
  view: 'inbox' | 'task' | 'team' | 'playbook' | 'pilot' | 'studio' | 'skills' | 'settings' | 'dashboard' | 'repo';
  sidebarWidth: number;
  inspectorWidth: number;
  evidenceTab: 'record' | 'diff' | 'checks' | 'history' | 'report';
  inspectorTab: 'diff' | 'check' | 'preview' | 'screenshot';
  drawerOpen: boolean;
  trayExplained: boolean;
  terminalOpen: boolean;
  terminalHeight: number;
  showSplash: boolean;
  density: 'comfortable' | 'compact';
}

export type MenuCommand =
  | 'open-repository' | 'new-task' | 'command-palette' | 'next-decision' | 'current-diff' | 'latest-handoff' | 'try-sample' | 'show-team'
  | 'show-studio' | 'show-skills' | 'toggle-terminal' | 'quick-actions' | 'show-settings' | 'show-inbox' | 'show-dashboard';

export interface SpecwingApi {
  version: string;
  platform: string;
  chooseRepository(): Promise<{ project: Project; dirty: boolean } | null>;
  trySample(): Promise<Project>;
  snapshot(): Promise<Snapshot>;
  eventsAfter(cursor: number): Promise<TaskEvent[]>;
  taskDetail(taskId: string): Promise<any>;
  taskDiff(taskId: string, revision?: string): Promise<{ from: string; to: string; diff: string; files: { path: string; status: string; additions: number; deletions: number }[] }>;
  assignTask(input: AssignInput): Promise<Task>;
  answerDecision(input: { decisionId: string; answer: string; saveAsRule: boolean }): Promise<Task>;
  cancelAttempt(taskId: string): Promise<void>;
  pauseTask(taskId: string): Promise<void>;
  retryTask(taskId: string): Promise<Task>;
  renameTask(taskId: string, title: string): Promise<void>;
  acceptCriterion(input: { taskId: string; criterionId: string; by: string; reason: string }): Promise<void>;
  reviewHunk(input: { taskId: string; file: string; hunkHeader: string; lineText: string; body: string }): Promise<unknown>;
  sendReviewNotes(taskId: string): Promise<void>;
  exportPatch(taskId: string): Promise<string | null>;
  saveReport(taskId: string): Promise<string | null>;
  copyText(text: string): Promise<void>;
  artifactImage(artifactId: string): Promise<string | null>;
  checkLog(runId: string): Promise<string>;
  openExternal(url: string): Promise<boolean>;
  showPreview(input: { url: string; bounds: { x: number; y: number; width: number; height: number } }): Promise<boolean>;
  hidePreview(): Promise<void>;
  saveWorker(worker: Worker): Promise<Worker>;
  saveConnection(connection: ProviderConnection): Promise<void>;
  chooseExecutable(connectionId: string): Promise<ProviderConnection | null>;
  probeConnection(id: string, live: boolean): Promise<any>;
  getDefaultTeam(): Promise<Record<string, string>>;
  setDefaultTeam(team: Record<string, string>): Promise<void>;
  activeRules(projectId: string): Promise<{ id: string; version: number; topic: string; rule: string; author: string; savedAt: string }[]>;
  ruleHistory(id: string): Promise<any[]>;
  saveRule(input: { projectId: string; topic: string; rule: string; id?: string }): Promise<unknown>;
  retireRule(id: string): Promise<void>;
  exportMetrics(): Promise<string | null>;
  loadUiState(): Promise<Partial<UiState>>;
  saveUiState(state: Partial<UiState>): Promise<void>;
  // skills & MCP
  listSkills(): Promise<Skill[]>;
  installSkillGit(url: string, subpath?: string | null): Promise<Skill[]>;
  installSkillFolder(): Promise<Skill[] | null>;
  removeSkill(id: string): Promise<void>;
  openSkillsFolder(): Promise<void>;
  listMcp(): Promise<McpServer[]>;
  saveMcp(server: McpServer): Promise<McpServer[]>;
  removeMcp(id: string): Promise<McpServer[]>;
  setLoadout(workerId: string, loadout: AgentLoadout): Promise<AgentLoadout>;
  // direct agent jobs
  startJob(input: StartJobInput): Promise<AgentJob>;
  cancelJob(id: string): Promise<void>;
  jobDiff(id: string): Promise<{ diff: string; files: { path: string; status: string; additions: number; deletions: number }[] }>;
  jobLog(id: string): Promise<string>;
  // terminals & folders
  runShell(input: { termId: string; scope: WorkspaceScope; command: string; cwd?: string | null }): Promise<{ code: number | null; durationMs: number; cwd: string }>;
  // repositories, jobs, profiles, dashboard
  removeProject(projectId: string, cleanup: boolean): Promise<{ removed: boolean }>;
  discardJob(id: string, deleteBranch: boolean): Promise<void>;
  exportJobPatch(id: string): Promise<string | null>;
  setProfile(workerId: string, profile: Partial<AgentProfile>): Promise<AgentProfile>;
  dashboard(): Promise<Dashboard>;
  stopShell(termId: string): Promise<void>;
  openSystemTerminal(scope: WorkspaceScope): Promise<boolean>;
  openFolder(scope: WorkspaceScope): Promise<boolean>;
  // app settings
  getAppSettings(): Promise<AppSettings>;
  setAppSettings(settings: AppSettings): Promise<void>;
  onTaskEvent(cb: (e: TaskEvent) => void): () => void;
  onLog(cb: (l: LogChunk) => void): () => void;
  onJob(cb: (job: AgentJob) => void): () => void;
  onMenu(cb: (cmd: MenuCommand) => void): () => void;
  onOpenTask(cb: (taskId: string) => void): () => void;
}
