import type { McpServer, ProviderConnection, ProbeState, RoleId, Skill, Task, Worker } from '../types.ts';

export interface ProbeResult {
  state: ProbeState;
  version: string | null;
  executable: string | null;
  detail: string;
  capabilities: { headless: boolean; jsonEvents: boolean; modelSelect: boolean; writeSandbox: boolean; interactiveOnly: boolean };
}

export interface AdapterEvent {
  kind: 'progress' | 'message' | 'tool' | 'usage' | 'log';
  text: string;
  data?: Record<string, unknown>;
}

export interface AdapterRunInput {
  task: Task;
  role: RoleId;
  worker: Worker;
  connection: ProviderConnection;
  worktree: string; // the only directory the provider may write (developer) or read
  writable: boolean;
  prompt: string;
  scenarioStep?: string; // fixture only
  signal: AbortSignal;
  onEvent: (e: AdapterEvent) => void;
  onProviderCallStarted: () => void;
  /** Skills and MCP servers given to this run (Specwing library + per-run config file). */
  extras?: { skills: Skill[]; mcp: McpServer[]; mcpConfigPath: string | null; deniedTools?: string[] };
}

export interface AdapterResult {
  status: 'ok' | 'error' | 'rate_limited' | 'auth_required' | 'canceled' | 'unsupported';
  summary: string;
  structured: unknown;
  files?: { path: string; content: string }[]; // fixture-provided edits; live CLIs edit the worktree directly
  usage: { inputTokens?: number; outputTokens?: number; cacheReadTokens?: number; costUsd?: number } | null;
  model: string | null;
  modelCertain: boolean;
  simulated: boolean;
  raw: string;
}

export interface Adapter {
  kind: ProviderConnection['kind'];
  displayName: string;
  probe(conn: ProviderConnection, opts?: { live?: boolean }): Promise<ProbeResult>;
  run(input: AdapterRunInput): Promise<AdapterResult>;
}

export function classifyFailure(text: string): AdapterResult['status'] {
  if (/rate.?limit|429|quota|usage limit|too many requests|resource.?exhausted/i.test(text)) return 'rate_limited';
  if (/not (logged|signed) in|unauthori[sz]ed|401|authenticat|please log ?in|login required|invalid api key/i.test(text)) return 'auth_required';
  return 'error';
}

/** Extract the last JSON object from model text, tolerating code fences and partial output. */
export function extractJson(text: string): unknown {
  const fenced = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]!);
  const candidates = [...fenced.reverse(), text];
  for (const c of candidates) {
    const start = c.indexOf('{');
    const end = c.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(c.slice(start, end + 1));
      } catch {
        /* try next */
      }
    }
  }
  return null;
}
