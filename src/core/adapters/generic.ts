// Generic adapter for catalog CLIs without a dedicated adapter (Copilot CLI, Cursor Agent, OpenCode, Aider…).
// Runs the vendor's documented non-interactive command in the worktree. Output is plain text: the final
// text becomes the summary and any JSON object in it becomes the structured result.
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run } from '../proc.ts';
import { resolveExecutable } from './cli.ts';
import { classifyFailure, extractJson } from './types.ts';
import type { Adapter, AdapterResult, AdapterRunInput, ProbeResult } from './types.ts';
import { extraArgs, providerEnv } from '../secrets.ts';
import type { AgentCli } from '../../shared/agents.ts';
import type { ProviderConnection } from '../types.ts';

const ARG_PROMPT_LIMIT = 6000; // Windows caps a command line at ~32k characters; keep long prompts in a file

export class GenericCliAdapter implements Adapter {
  kind: ProviderConnection['kind'];
  displayName: string;
  cli: AgentCli;
  constructor(cli: AgentCli) {
    this.cli = cli;
    this.kind = cli.id;
    this.displayName = cli.name;
  }

  async probe(conn: ProviderConnection, opts: { live?: boolean } = {}): Promise<ProbeResult> {
    const caps = { headless: !!this.cli.headless, jsonEvents: false, modelSelect: false, writeSandbox: false, interactiveOnly: !this.cli.headless };
    const argv = resolveExecutable(conn.executable ?? this.cli.command);
    if (!argv) {
      return { state: 'not_installed', version: null, executable: null, capabilities: caps, detail: `${this.cli.name} was not found. Install it from Settings → Agents, or choose its executable.` };
    }
    const v = await run([...argv, '--version'], { cwd: os.tmpdir(), timeoutMs: 20_000 });
    const version = (v.stdout || v.stderr).trim().split('\n')[0]?.slice(0, 80) ?? null;
    if (!opts.live) {
      return { state: 'installed', version, executable: argv.join(' '), capabilities: caps, detail: `Installed${version ? ` (${version})` : ''}. Runs headless as: ${this.cli.display}` };
    }
    const r = await this.exec(argv, conn, os.tmpdir(), 'Reply with the single word: ready', null, 90_000);
    if (r.code === 0) return { state: 'verified_live', version, executable: argv.join(' '), capabilities: caps, detail: 'A live call succeeded just now.' };
    const cls = classifyFailure(r.combined);
    return {
      state: cls === 'rate_limited' ? 'rate_limited' : cls === 'auth_required' ? 'authentication_required' : 'unverified', version, executable: argv.join(' '), capabilities: caps,
      detail: cls === 'auth_required' ? `Sign in to ${this.cli.name} first (Settings → AI accounts).` : r.combined.trim().slice(0, 400) || 'The live call failed.',
    };
  }

  private async exec(argv: string[], conn: ProviderConnection, cwd: string, prompt: string, input: AdapterRunInput | null, timeoutMs: number) {
    const h = this.cli.headless!;
    let promptFile: string | null = null;
    let argPrompt = prompt;
    if (h.prompt === 'arg' && prompt.length > ARG_PROMPT_LIMIT) {
      const dir = mkdtempSync(path.join(os.tmpdir(), 'specwing-prompt-'));
      promptFile = path.join(dir, 'TASK.md');
      writeFileSync(promptFile, prompt);
      argPrompt = `Read the task in ${promptFile} and carry it out in the current directory. Follow every instruction in that file.`;
    }
    const args = h.args.map((a) => (a === '{prompt}' ? argPrompt : a));
    const model = input?.worker.model ? ['--model', input.worker.model] : [];
    try {
      return await run([...argv, ...args, ...model, ...extraArgs(conn.kind)], {
        cwd, timeoutMs, maxBytes: 4_000_000, signal: input?.signal,
        input: h.prompt === 'stdin' ? prompt : undefined,
        env: { ...process.env, NO_COLOR: '1', ...(h.env ?? {}), ...providerEnv(conn.kind) },
        onData: input ? (stream, chunk) => input.onEvent({ kind: stream === 'stdout' ? 'progress' : 'log', text: chunk.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '') }) : undefined,
      });
    } finally {
      if (promptFile) rmSync(path.dirname(promptFile), { recursive: true, force: true });
    }
  }

  async run(input: AdapterRunInput): Promise<AdapterResult> {
    const base = { structured: null, usage: null, model: input.worker.model, modelCertain: false, simulated: false, raw: '' };
    if (!this.cli.headless) return { ...base, status: 'unsupported', summary: `${this.cli.name} has no headless mode Specwing can drive.` };
    const argv = resolveExecutable(input.connection.executable ?? this.cli.command);
    if (!argv) return { ...base, status: 'error', summary: `${this.cli.name} is not installed on this computer.` };
    input.onProviderCallStarted();
    const r = await this.exec(argv, input.connection, input.worktree, input.prompt, input, 30 * 60_000);
    if (r.canceled) return { ...base, status: 'canceled', summary: 'Canceled by the owner.', raw: r.combined };
    const text = r.stdout.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').trim();
    if (r.code !== 0) return { ...base, status: classifyFailure(r.combined), summary: (r.stderr || text || `Exited with code ${r.code}`).trim().slice(-1000), raw: r.combined };
    return { ...base, status: 'ok', summary: text.slice(-4000) || 'The agent finished without a final message.', structured: extractJson(text), raw: r.combined };
  }
}
