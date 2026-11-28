// Skill library and MCP wiring for agent runs.
// Skills are folders with a SKILL.md (frontmatter: name, description) installed under <data>/skills.
// MCP servers are passed to provider CLIs per run; Specwing never starts them itself.
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { git } from './git.ts';
import type { McpServer, Skill } from './types.ts';
import { newId, nowIso, slugify } from './util.ts';
import { MCP_PRESETS } from '../shared/catalog.ts';

const META = '.specwing-skill.json';
const SKIP = new Set(['.git', 'node_modules', '.venv', '__pycache__']);

export function parseFrontmatter(text: string): { name?: string; description?: string } {
  const m = text.match(/^﻿?---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const out: Record<string, string> = {};
  const lines = m[1]!.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i]!.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2]!.trim();
    if (v === '|' || v === '>' || v === '|-' || v === '>-') {
      const block: string[] = [];
      while (i + 1 < lines.length && /^\s+/.test(lines[i + 1]!)) block.push(lines[++i]!.trim());
      v = block.join(' ');
    }
    out[kv[1]!.toLowerCase()] = v.replace(/^["']|["']$/g, '');
  }
  return { name: out.name, description: out.description };
}

function dirSize(dir: string, cap = 2_000_000_000): number {
  let total = 0;
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      if (total > cap) return;
      const abs = path.join(d, name);
      const st = lstatSync(abs);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) walk(abs);
      else total += st.size;
    }
  };
  try {
    walk(dir);
  } catch {
    /* unreadable entry */
  }
  return total;
}

/** Remove a directory Specwing created. Git object files are read-only on Windows, so clear that first. */
export function rmTree(dir: string) {
  if (!existsSync(dir)) return;
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    return;
  } catch {
    /* fall through */
  }
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const abs = path.join(d, name);
      const st = lstatSync(abs);
      if (st.isSymbolicLink()) continue;
      try {
        chmodSync(abs, 0o666);
      } catch {
        /* ignore */
      }
      if (st.isDirectory()) walk(abs);
    }
  };
  try {
    walk(dir);
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  } catch {
    /* leave it; it is inside Specwing's own data folder */
  }
}

/** Folders under `root` (depth ≤ 4) that contain a SKILL.md. */
export function findSkillDirs(root: string): string[] {
  const out: string[] = [];
  const walk = (d: string, depth: number) => {
    if (existsSync(path.join(d, 'SKILL.md'))) {
      out.push(d);
      return; // a skill's own sub-folders are resources, not more skills
    }
    if (depth >= 4) return;
    for (const name of readdirSync(d)) {
      if (SKIP.has(name) || name.startsWith('.')) continue;
      const abs = path.join(d, name);
      if (lstatSync(abs).isDirectory()) walk(abs, depth + 1);
    }
  };
  walk(root, 0);
  return out;
}

export function validateGitUrl(url: string): string {
  const u = url.trim();
  if (u.startsWith('-')) throw new Error('That does not look like a Git URL.');
  let parsed: URL;
  try {
    parsed = new URL(u);
  } catch {
    throw new Error('Use an https:// Git URL, for example https://github.com/owner/repo.git');
  }
  if (parsed.protocol !== 'https:') throw new Error('Only https:// Git URLs are supported for skills.');
  if (parsed.username || parsed.password) throw new Error('Remove credentials from the URL; Git uses your own sign-in.');
  return u;
}

/** Accept https://github.com/o/r/tree/<branch>/<path> as a repo + sub-folder. */
export function splitGitHubTreeUrl(url: string): { repo: string; path: string | null } {
  const m = url.match(/^https:\/\/github\.com\/([^/]+)\/([^/#?]+?)(?:\.git)?\/tree\/[^/]+\/(.+?)\/?$/);
  if (m) return { repo: `https://github.com/${m[1]}/${m[2]}.git`, path: m[3]! };
  return { repo: url, path: null };
}

export class SkillLibrary {
  root: string;
  staging: string;

  constructor(dataDir: string) {
    this.root = path.join(dataDir, 'skills');
    this.staging = path.join(dataDir, 'skill-staging');
    mkdirSync(this.root, { recursive: true });
  }

  list(): Skill[] {
    if (!existsSync(this.root)) return [];
    const out: Skill[] = [];
    for (const id of readdirSync(this.root).sort()) {
      const dir = path.join(this.root, id);
      const file = path.join(dir, 'SKILL.md');
      if (!existsSync(file)) continue;
      const fm = parseFrontmatter(readFileSync(file, 'utf8'));
      let meta: { source?: string; installedAt?: string; sizeBytes?: number } = {};
      try {
        meta = JSON.parse(readFileSync(path.join(dir, META), 'utf8'));
      } catch {
        /* added by hand */
      }
      out.push({
        id, name: fm.name ?? id, description: fm.description ?? '', dir, source: meta.source ?? 'folder',
        installedAt: meta.installedAt ?? statSync(file).mtime.toISOString(), sizeBytes: meta.sizeBytes ?? 0,
      });
    }
    return out;
  }

  get(id: string): Skill | null {
    return this.list().find((s) => s.id === id) ?? null;
  }

  resolve(ids: string[]): Skill[] {
    const all = this.list();
    return [...new Set(ids)].map((id) => all.find((s) => s.id === id)).filter((s): s is Skill => !!s);
  }

  private adopt(dirs: string[], source: string): Skill[] {
    const installed: string[] = [];
    for (const src of dirs) {
      const fm = parseFrontmatter(readFileSync(path.join(src, 'SKILL.md'), 'utf8'));
      const id = slugify(fm.name || path.basename(src), 60);
      const dest = path.join(this.root, id);
      rmTree(dest);
      cpSync(src, dest, { recursive: true, filter: (p) => !SKIP.has(path.basename(p)) });
      writeFileSync(path.join(dest, META), JSON.stringify({ source, installedAt: nowIso(), sizeBytes: dirSize(dest) }, null, 2));
      installed.push(id);
    }
    return this.resolve(installed);
  }

  /** Clone a repository (sparse when a sub-folder is given) and install every skill found in it. */
  async installFromGit(url: string, subpath: string | null = null): Promise<Skill[]> {
    const split = splitGitHubTreeUrl(validateGitUrl(url));
    const repo = split.repo;
    const sub = (subpath?.trim() || split.path || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || null;
    if (sub && (sub.split('/').includes('..') || sub.startsWith('-'))) throw new Error('Invalid sub-folder.');
    const tmp = path.join(this.staging, newId('clone'));
    mkdirSync(this.staging, { recursive: true });
    try {
      const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
      const clone = sub
        ? ['clone', '--depth', '1', '--filter=blob:none', '--sparse', '--', repo, tmp]
        : ['clone', '--depth', '1', '--', repo, tmp];
      const r = await git(this.staging, clone, { allowFail: true, env });
      if (r.code !== 0) throw new Error(`git clone failed: ${(r.stderr || r.stdout).trim().slice(0, 400)}`);
      if (sub) {
        const s = await git(tmp, ['sparse-checkout', 'set', '--', sub], { allowFail: true, env });
        if (s.code !== 0) throw new Error(`Could not check out ${sub}: ${(s.stderr || s.stdout).trim().slice(0, 300)}`);
      }
      const base = sub ? path.join(tmp, ...sub.split('/')) : tmp;
      if (!existsSync(base)) throw new Error(`${sub} does not exist in ${repo}.`);
      const dirs = findSkillDirs(base);
      if (!dirs.length) throw new Error('No SKILL.md was found in that repository or folder.');
      return this.adopt(dirs, sub ? `${repo}#${sub}` : repo);
    } finally {
      rmTree(tmp);
    }
  }

  installFromFolder(dir: string): Skill[] {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error('Choose a folder.');
    const dirs = findSkillDirs(dir);
    if (!dirs.length) throw new Error('No SKILL.md was found in that folder.');
    return this.adopt(dirs, `folder:${dir}`);
  }

  remove(id: string) {
    const dir = path.resolve(this.root, id);
    if (path.dirname(dir) !== path.resolve(this.root)) throw new Error('Invalid skill id.');
    rmTree(dir);
  }

  /**
   * Copy skills into <worktree>/.claude/skills so Claude Code discovers them natively.
   * Returns the folders it created; the caller removes them before committing.
   */
  inject(worktree: string, skills: Skill[]): string[] {
    const created: string[] = [];
    const base = path.join(worktree, '.claude', 'skills');
    for (const s of skills) {
      const dest = path.join(base, s.id);
      if (existsSync(dest)) continue; // the repository ships its own copy; leave it alone
      mkdirSync(base, { recursive: true });
      cpSync(s.dir, dest, { recursive: true, filter: (p) => path.basename(p) !== META });
      created.push(dest);
    }
    return created;
  }

  cleanup(created: string[], worktree: string) {
    for (const d of created) rmTree(d);
    for (const p of [path.join(worktree, '.claude', 'skills'), path.join(worktree, '.claude')]) {
      try {
        if (existsSync(p) && readdirSync(p).length === 0) rmSync(p, { recursive: true });
      } catch {
        /* ignore */
      }
    }
  }
}

// ---------------------------------------------------------------- MCP

export function defaultMcpServers(): McpServer[] {
  return MCP_PRESETS.map((p) => ({
    id: p.id, label: p.label, command: p.command, args: [...p.args], env: { ...p.env }, enabled: false, preset: p.id, description: p.description,
  }));
}

export function normalizeMcp(s: Partial<McpServer>): McpServer {
  const id = slugify(String(s.id ?? s.label ?? 'server'), 40).replace(/-/g, '_');
  if (!s.command || typeof s.command !== 'string') throw new Error('An MCP server needs a command.');
  return {
    id, label: String(s.label ?? id).slice(0, 80), command: s.command.trim(), args: Array.isArray(s.args) ? s.args.map(String) : [],
    env: Object.fromEntries(Object.entries(s.env ?? {}).filter(([k]) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k)).map(([k, v]) => [k, String(v)])),
    enabled: Boolean(s.enabled), preset: s.preset ?? null, description: String(s.description ?? '').slice(0, 300),
  };
}

const SHIMS = /^(npx|npm|pnpm|yarn|bunx|uvx)$/i;

/** npx & co. are .cmd shims on Windows; Claude Code and Codex need cmd /c to start them. */
export function launchSpec(s: McpServer, platform = process.platform): { command: string; args: string[] } {
  if (platform === 'win32' && SHIMS.test(s.command)) return { command: 'cmd', args: ['/c', s.command, ...s.args] };
  return { command: s.command, args: s.args };
}

export function claudeMcpConfig(servers: McpServer[]): { mcpServers: Record<string, { command: string; args: string[]; env: Record<string, string> }> } {
  return {
    mcpServers: Object.fromEntries(servers.map((s) => {
      const l = launchSpec(s);
      return [s.id, { command: l.command, args: l.args, env: s.env }];
    })),
  };
}

/** Codex reads MCP servers from config; pass them as -c overrides (TOML values). */
export function codexMcpArgs(servers: McpServer[]): string[] {
  const out: string[] = [];
  for (const s of servers) {
    const l = launchSpec(s);
    out.push('-c', `mcp_servers.${s.id}.command=${JSON.stringify(l.command)}`);
    out.push('-c', `mcp_servers.${s.id}.args=${JSON.stringify(l.args)}`);
    const env = Object.entries(s.env);
    if (env.length) out.push('-c', `mcp_servers.${s.id}.env={ ${env.map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join(', ')} }`);
  }
  return out;
}

export function skillsPromptBlock(skills: Skill[], injected: boolean): string {
  if (!skills.length) return '';
  return [
    'Skills available for this run. Before you start, read the SKILL.md of each skill that fits the work and follow it:',
    ...skills.map((s) => `- ${s.name}: ${s.description.slice(0, 240)}\n  ${injected ? `.claude/skills/${s.id}/SKILL.md (also ` : ''}${path.join(s.dir, 'SKILL.md')}${injected ? ')' : ''}`),
  ].join('\n');
}

export function mcpPromptBlock(servers: McpServer[]): string {
  if (!servers.length) return '';
  return `MCP tools available for this run: ${servers.map((s) => `${s.label} (mcp__${s.id}__*)`).join(', ')}. Use them when they help verify the work.`;
}
