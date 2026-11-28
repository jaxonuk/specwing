import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { run, which } from '../proc.ts';
import type { Adapter, AdapterResult, AdapterRunInput, ProbeResult } from './types.ts';
import { classifyFailure, extractJson } from './types.ts';
import { codexMcpArgs } from '../skills.ts';
import type { ProviderConnection } from '../types.ts';

/**
 * Resolve a command to an argv prefix that can be spawned without a shell.
 * npm/pnpm install `.cmd` shims on Windows; Node refuses to spawn those without a
 * shell, so we read the shim and call its Node entry point directly.
 */
export function resolveExecutable(nameOrPath: string): string[] | null {
  const found = path.isAbsolute(nameOrPath) ? (existsSync(nameOrPath) ? nameOrPath : null) : which(nameOrPath);
  if (!found) return null;
  const ext = path.extname(found).toLowerCase();
  if (ext === '.cmd' || ext === '.bat' || ext === '.ps1') {
    const shim = readFileSync(found, 'utf8');
    const m = shim.match(/"%~?dp0%?\\?([^"]+?\.(?:c?js|mjs))"/i) ?? shim.match(/\$basedir[/\\]([^"\s]+?\.(?:c?js|mjs))/i);
    if (!m) return null;
    const entry = path.resolve(path.dirname(found), m[1]!.replace(/\\/g, path.sep));
    if (!existsSync(entry)) return null;
    const node = which('node');
    if (!node) return null;
    return [node, entry];
  }
  return [found];
}

interface CliSpec {
  kind: ProviderConnection['kind'];
  displayName: string;
  defaultCommand: string;
  versionArgs: string[];
  helpArgs: string[];
  requiredFlags: string[]; // must appear in --help output for this adapter to be usable
  authHint: string;
  buildArgs: (i: AdapterRunInput) => string[];
  parse: (stdout: string) => { text: string; model: string | null; usage: AdapterResult['usage']; error: string | null };
  liveProbeArgs?: string[];
}

class CliAdapter implements Adapter {
  kind: ProviderConnection['kind'];
  displayName: string;
  spec: CliSpec;
  constructor(spec: CliSpec) {
    this.spec = spec;
    this.kind = spec.kind;
    this.displayName = spec.displayName;
  }

  async probe(conn: ProviderConnection, opts: { live?: boolean } = {}): Promise<ProbeResult> {
    const caps = { headless: false, jsonEvents: false, modelSelect: false, writeSandbox: false, interactiveOnly: false };
    const argv = resolveExecutable(conn.executable ?? this.spec.defaultCommand);
    if (!argv) {
      return { state: 'not_installed', version: null, executable: null, capabilities: caps,
        detail: `${this.displayName} was not found on PATH. Install it, or choose its executable in Team → Connections.` };
    }
    const v = await run([...argv, ...this.spec.versionArgs], { cwd: os.tmpdir(), timeoutMs: 20_000 });
    const version = (v.stdout || v.stderr).trim().split('\n')[0] ?? null;
    const help = await run([...argv, ...this.spec.helpArgs], { cwd: os.tmpdir(), timeoutMs: 20_000 });
    const helpText = help.stdout + help.stderr;
    const missing = this.spec.requiredFlags.filter((f) => !helpText.includes(f));
    caps.headless = missing.length === 0;
    caps.jsonEvents = /json/i.test(helpText);
    caps.modelSelect = /--model\b|-m\b/.test(helpText);
    caps.writeSandbox = true;
    if (missing.length) {
      return { state: 'unverified', version, executable: argv.join(' '), capabilities: { ...caps, interactiveOnly: true },
        detail: `Installed, but this version's help output does not list ${missing.join(', ')}. Headless runs are disabled for this version.` };
    }
    if (!opts.live) {
      return { state: 'installed', version, executable: argv.join(' '), capabilities: caps,
        detail: `Installed (${version}). Authentication is handled by the vendor: ${this.spec.authHint} Run "Verify" to make a small live call.` };
    }
    const live = await run([...argv, ...(this.spec.liveProbeArgs ?? [])], {
      cwd: os.tmpdir(), timeoutMs: 90_000, input: 'Reply with the single word: ready',
    });
    const out = live.stdout + live.stderr;
    if (live.code === 0) {
      return { state: 'verified_live', version, executable: argv.join(' '), capabilities: caps, detail: 'A live call succeeded just now.' };
    }
    const cls = classifyFailure(out);
    return {
      state: cls === 'rate_limited' ? 'rate_limited' : cls === 'auth_required' ? 'authentication_required' : 'unverified',
      version, executable: argv.join(' '), capabilities: caps,
      detail: cls === 'auth_required' ? `Sign in with the vendor's own flow: ${this.spec.authHint}` : out.trim().slice(0, 400) || 'The live call failed.',
    };
  }

  async run(input: AdapterRunInput): Promise<AdapterResult> {
    const argv = resolveExecutable(input.connection.executable ?? this.spec.defaultCommand);
    const base = { structured: null, usage: null, model: input.worker.model, modelCertain: false, simulated: false, raw: '' };
    if (!argv) return { ...base, status: 'error', summary: `${this.displayName} is not installed on this host (${input.connection.host}).` };
    input.onProviderCallStarted();
    let lineBuf = '';
    const r = await run([...argv, ...this.spec.buildArgs(input)], {
      cwd: input.worktree,
      env: { ...process.env, NO_COLOR: '1' },
      input: input.prompt, // ticket text travels on stdin, never through argv or a shell
      signal: input.signal,
      timeoutMs: 30 * 60_000,
      maxBytes: 4_000_000,
      onData: (stream, chunk) => {
        if (stream !== 'stdout') return input.onEvent({ kind: 'log', text: chunk });
        lineBuf += chunk;
        const lines = lineBuf.split('\n');
        lineBuf = lines.pop() ?? '';
        for (const l of lines) {
          const t = l.trim();
          if (!t) continue;
          try {
            const ev = JSON.parse(t);
            const label = ev.type ?? ev.event ?? 'event';
            input.onEvent({ kind: 'progress', text: describeEvent(ev) ?? String(label), data: ev });
          } catch {
            input.onEvent({ kind: 'log', text: l });
          }
        }
      },
    });
    if (r.canceled) return { ...base, status: 'canceled', summary: 'Canceled by the owner.', raw: r.combined };
    const parsed = this.spec.parse(r.stdout);
    if (r.code !== 0 || parsed.error) {
      const text = parsed.error ?? r.stderr ?? r.stdout;
      return { ...base, status: classifyFailure(text + r.stderr), summary: (text || `Exited with code ${r.code}`).trim().slice(0, 1000), raw: r.combined };
    }
    return {
      ...base,
      status: 'ok',
      summary: parsed.text.trim().slice(0, 4000) || 'The provider finished without a final message.',
      structured: extractJson(parsed.text),
      usage: parsed.usage,
      model: parsed.model ?? input.worker.model,
      modelCertain: parsed.model !== null,
      raw: r.combined,
    };
  }
}

const short = (v: unknown, n = 160) => {
  const t = typeof v === 'string' ? v : JSON.stringify(v ?? '');
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

/** Turn a provider's JSON event into one readable terminal line (Claude Code stream-json, Codex JSONL). */
export function describeEvent(ev: any): string | null {
  if (!ev || typeof ev !== 'object') return null;
  // Claude Code
  if (ev.type === 'system' && ev.subtype === 'init') {
    const mcp = Array.isArray(ev.mcp_servers) ? ev.mcp_servers.map((m: any) => `${m.name}:${m.status}`).join(' ') : '';
    return `● session ${ev.model ?? ''}${mcp ? ` · mcp ${mcp}` : ''}`;
  }
  if (ev.type === 'assistant' && Array.isArray(ev.message?.content)) {
    const parts = ev.message.content.map((c: any) =>
      c.type === 'text' ? c.text : c.type === 'tool_use' ? `▸ ${c.name} ${short(c.input?.command ?? c.input?.file_path ?? c.input?.pattern ?? c.input?.url ?? c.input)}` : null,
    ).filter(Boolean);
    return parts.length ? parts.join('\n') : null;
  }
  if (ev.type === 'user' && Array.isArray(ev.message?.content)) {
    const r = ev.message.content.find((c: any) => c.type === 'tool_result');
    if (r) return `  ↳ ${r.is_error ? 'error: ' : ''}${short(Array.isArray(r.content) ? r.content.map((x: any) => x.text ?? '').join(' ') : r.content, 200)}`;
    return null;
  }
  if (ev.type === 'result') return `${ev.is_error ? '✗' : '✓'} ${short(ev.result ?? ev.subtype, 400)}${ev.total_cost_usd ? ` · $${Number(ev.total_cost_usd).toFixed(3)}` : ''}`;
  // Codex
  if (ev.type === 'item.completed' || ev.type === 'item.started') {
    const it = ev.item ?? {};
    if (it.type === 'agent_message') return it.text ?? null;
    if (it.type === 'reasoning') return it.text ? `· ${short(it.text, 240)}` : null;
    if (it.type === 'command_execution') return ev.type === 'item.started' ? `$ ${it.command}` : `  ↳ exit ${it.exit_code ?? '?'}`;
    if (it.type === 'file_change') return `✎ ${(it.changes ?? []).map((c: any) => c.path).join(', ')}`;
    if (it.type === 'mcp_tool_call') return `▸ ${it.server}.${it.tool}`;
  }
  if (ev.type === 'turn.failed' || ev.type === 'error') return `✗ ${short(ev.error?.message ?? ev.message, 300)}`;
  return null;
}

function jsonLines(stdout: string): any[] {
  const out: any[] = [];
  for (const l of stdout.split('\n')) {
    const t = l.trim();
    if (!t.startsWith('{')) continue;
    try {
      out.push(JSON.parse(t));
    } catch {
      /* partial line */
    }
  }
  return out;
}

// Codex CLI: `codex exec --json` streams JSONL events; the prompt is read from stdin with "-".
export const codexAdapter = new CliAdapter({
  kind: 'codex',
  displayName: 'Codex CLI',
  defaultCommand: 'codex',
  versionArgs: ['--version'],
  helpArgs: ['exec', '--help'],
  requiredFlags: ['--json', '--sandbox'],
  authHint: 'run "codex login" in a terminal (ChatGPT sign-in or an API key configured through Codex).',
  liveProbeArgs: ['exec', '--skip-git-repo-check', '--sandbox', 'read-only', '-'],
  buildArgs: (i) => [
    'exec', '--json', '--skip-git-repo-check', '--cd', i.worktree,
    '--sandbox', i.writable ? 'workspace-write' : 'read-only',
    ...(i.worker.model ? ['--model', i.worker.model] : []),
    ...codexMcpArgs(i.extras?.mcp ?? []),
    '-',
  ],
  parse: (stdout) => {
    let text = '';
    let model: string | null = null;
    let usage: AdapterResult['usage'] = null;
    let error: string | null = null;
    for (const ev of jsonLines(stdout)) {
      if (ev.type === 'item.completed' && ev.item?.type === 'agent_message') text = ev.item.text ?? text;
      if (ev.type === 'turn.completed' && ev.usage) usage = { inputTokens: ev.usage.input_tokens, outputTokens: ev.usage.output_tokens, cacheReadTokens: ev.usage.cached_input_tokens };
      if (ev.type === 'turn.failed' || ev.type === 'error') error = ev.error?.message ?? ev.message ?? 'Codex reported an error';
      if (ev.model) model = String(ev.model);
    }
    return { text, model, usage, error };
  },
});

/**
 * Claude Code arguments. Skills are readable through --add-dir (and copied into the worktree for
 * writable runs); MCP servers come from a per-run --mcp-config file and are pre-approved by name.
 */
export function claudeArgs(i: AdapterRunInput): string[] {
  const skills = i.extras?.skills ?? [];
  const mcp = i.extras?.mcp ?? [];
  const extraTools = [...(skills.length ? ['Skill'] : []), ...mcp.map((m) => `mcp__${m.id}`)];
  const allowed = i.writable ? extraTools : ['Read', 'Grep', 'Glob', ...extraTools];
  return [
    '-p', '--output-format', 'stream-json', '--verbose',
    '--permission-mode', i.writable ? 'acceptEdits' : 'plan',
    ...(allowed.length ? ['--allowedTools', allowed.join(',')] : []),
    ...(i.extras?.deniedTools?.length ? ['--disallowedTools', i.extras.deniedTools.join(',')] : []),
    ...(i.extras?.mcpConfigPath && mcp.length ? ['--mcp-config', i.extras.mcpConfigPath] : []),
    ...skills.flatMap((s) => ['--add-dir', s.dir]),
    ...(i.worker.model ? ['--model', i.worker.model] : []),
  ];
}

// Claude Code: `claude -p --output-format stream-json --verbose`; prompt on stdin.
export const claudeAdapter = new CliAdapter({
  kind: 'claude',
  displayName: 'Claude Code CLI',
  defaultCommand: 'claude',
  versionArgs: ['--version'],
  helpArgs: ['--help'],
  requiredFlags: ['--print', '--output-format'],
  authHint: 'run "claude" once in a terminal and complete its sign-in, or configure an API key through Claude Code.',
  liveProbeArgs: ['-p', '--output-format', 'json', '--max-turns', '1'],
  buildArgs: (i) => claudeArgs(i),
  parse: (stdout) => {
    let text = '';
    let model: string | null = null;
    let usage: AdapterResult['usage'] = null;
    let error: string | null = null;
    for (const ev of jsonLines(stdout)) {
      if (ev.type === 'system' && ev.subtype === 'init' && ev.model) model = String(ev.model);
      if (ev.type === 'result') {
        if (ev.is_error || (ev.subtype && ev.subtype !== 'success')) error = String(ev.result ?? ev.subtype);
        else text = String(ev.result ?? '');
        if (ev.usage) {
          usage = {
            inputTokens: (ev.usage.input_tokens ?? 0) + (ev.usage.cache_creation_input_tokens ?? 0), outputTokens: ev.usage.output_tokens,
            cacheReadTokens: ev.usage.cache_read_input_tokens, costUsd: ev.total_cost_usd,
          };
        }
      }
    }
    return { text, model, usage, error };
  },
});

// Google Antigravity CLI (Gemini personal accounts). Flags are confirmed from the installed
// version's --help at probe time; if they are absent the connection stays "unverified".
export const antigravityAdapter = new CliAdapter({
  kind: 'antigravity',
  displayName: 'Google Antigravity CLI',
  defaultCommand: process.env.SPECWING_ANTIGRAVITY_CMD ?? 'antigravity',
  versionArgs: ['--version'],
  helpArgs: ['--help'],
  requiredFlags: ['--headless'],
  authHint: "sign in with Google's own Antigravity flow on this machine.",
  liveProbeArgs: ['--headless', '--output-format', 'json'],
  buildArgs: (i) => ['--headless', '--output-format', 'json', ...(i.worker.model ? ['--model', i.worker.model] : [])],
  parse: (stdout) => {
    const evs = jsonLines(stdout);
    const last = evs[evs.length - 1] ?? null;
    const text = String(last?.response ?? last?.result ?? last?.text ?? stdout);
    return { text, model: last?.model ?? null, usage: null, error: last?.error ? String(last.error.message ?? last.error) : null };
  },
});
