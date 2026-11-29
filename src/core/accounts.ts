// Sign-in for vendor CLIs (Claude Code, Codex, Gemini CLI, Antigravity, the catalog CLIs) and GitHub.
// Specwing never sees a password or an OAuth token: it runs the vendor's own login command — inside
// Specwing when the CLI supports it (the CLI opens the browser), otherwise in a visible terminal — and
// reads the result back with the vendor's status command or the presence of its credential file.
// Several accounts per vendor work by pointing the CLI at its own config folder (CLAUDE_CONFIG_DIR, CODEX_HOME…).
import { existsSync, readFileSync } from 'node:fs';
import { spawn, type ChildProcess } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { killTree, run } from './proc.ts';
import { resolveExecutable } from './adapters/cli.ts';
import { ACCOUNT_HOME_ENV, API_KEY_ENV, hasProviderSecret, maskKey } from './secrets.ts';
import { AGENT_CLI_BY_ID } from '../shared/agents.ts';
import type { AccountStatus, ProviderConnection, ProviderKind } from './types.ts';
import { nowIso } from './util.ts';

export interface LoginOption {
  id: string;
  label: string;
  args: string[];
  hint: string;
  /** Runs inside Specwing (no terminal): the CLI opens the browser itself and we watch its output. */
  inline?: boolean;
}

type Env = Record<string, string>;
type StatusPart = Pick<AccountStatus, 'state' | 'method' | 'account' | 'detail'>;

interface AuthSpec {
  displayName: string;
  defaultCommand: string;
  logins: LoginOption[];
  logout: string[] | null;
  apiKey: 'env' | 'login' | null;
  status: (argv: string[], env: Env) => Promise<StatusPart>;
}

const home = () => os.homedir();
const readJson = (file: string): any => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};
const quick = (argv: string[], env: Env = {}) => run(argv, { cwd: os.tmpdir(), timeoutMs: 20_000, env: { ...process.env, NO_COLOR: '1', ...env } });

const BUILTIN: Partial<Record<ProviderKind, AuthSpec>> = {
  codex: {
    displayName: 'Codex (ChatGPT)',
    defaultCommand: 'codex',
    logins: [
      { id: 'browser', label: 'Sign in with ChatGPT', args: ['login'], inline: true, hint: 'Your browser opens the ChatGPT sign-in. Approve it and come back — Specwing notices automatically.' },
      { id: 'device', label: 'Use a device code', args: ['login', '--device-auth'], inline: true, hint: 'Open the link, sign in and type the code shown here. Works when the browser callback is blocked.' },
      { id: 'terminal', label: 'Sign in in a terminal', args: ['login'], hint: 'Runs "codex login" in a terminal window, if the in-app sign-in does not work.' },
    ],
    logout: ['logout'],
    apiKey: 'login',
    status: async (argv, env) => {
      const r = await quick([...argv, 'login', 'status'], env);
      const text = `${r.stdout}\n${r.stderr}`.trim();
      const m = text.match(/logged in using (?:an? )?([^\n]+)/i);
      if (m) {
        const how = m[1]!.trim();
        const isKey = /api key/i.test(how);
        const key = how.match(/(sk-[A-Za-z0-9*._-]+)/)?.[1] ?? null;
        return { state: isKey ? 'api_key' : 'signed_in', method: isKey ? 'API key' : how.replace(/\s*-\s*.*$/, ''), account: key ? maskKey(key) : codexEmail(env), detail: text.split('\n')[0]! };
      }
      if (/not logged in/i.test(text) || r.code !== 0) return { state: 'signed_out', method: null, account: null, detail: 'Not signed in to Codex.' };
      return { state: 'unknown', method: null, account: null, detail: text.slice(0, 200) || 'Codex did not report a status.' };
    },
  },
  claude: {
    displayName: 'Claude Code',
    defaultCommand: 'claude',
    logins: [
      { id: 'claudeai', label: 'Sign in with Claude', args: ['auth', 'login', '--claudeai'], inline: true, hint: 'Your browser opens claude.ai. Approve access with your Pro, Max, Team or Enterprise plan — Specwing notices automatically.' },
      { id: 'sso', label: 'Sign in with company SSO', args: ['auth', 'login', '--sso'], inline: true, hint: "Uses your organization's single sign-on (Okta, Google Workspace, Entra ID…)." },
      { id: 'console', label: 'Claude Console (API billing)', args: ['auth', 'login', '--console'], inline: true, hint: 'Bills usage to an Anthropic Console organization instead of a subscription.' },
      { id: 'terminal', label: 'Sign in in a terminal', args: [], hint: 'Opens Claude Code in a terminal; type /login there. Use this with older Claude Code versions.' },
    ],
    logout: ['auth', 'logout'],
    apiKey: 'env',
    status: async (argv, env) => {
      const r = await quick([...argv, 'auth', 'status', '--json'], env);
      const j = readJsonText(r.stdout);
      if (j && typeof j === 'object') {
        const loggedIn = Boolean(j.loggedIn ?? j.logged_in ?? j.authenticated);
        const account = j.email ?? j.account?.email ?? j.oauthAccount?.emailAddress ?? claudeEmail(env);
        const method = j.subscriptionType ? `Claude ${String(j.subscriptionType)}` : j.authMethod ?? j.auth_method ?? j.method ?? null;
        if (loggedIn) return { state: 'signed_in', method: method ? String(method) : 'Claude account', account: account ? String(account) : null, detail: 'Signed in with the Claude Code login.' };
        return { state: 'signed_out', method: null, account: null, detail: 'Not signed in to Claude Code.' };
      }
      // Older versions without `auth status`: fall back to the credential file.
      const creds = path.join(env.CLAUDE_CONFIG_DIR ?? process.env.CLAUDE_CONFIG_DIR ?? path.join(home(), '.claude'), '.credentials.json');
      if (existsSync(creds)) return { state: 'signed_in', method: 'Claude account', account: claudeEmail(env), detail: 'Found Claude Code credentials on this computer.' };
      if (/not (logged|signed) in|login required/i.test(r.stdout + r.stderr)) return { state: 'signed_out', method: null, account: null, detail: 'Not signed in to Claude Code.' };
      return { state: 'unknown', method: null, account: claudeEmail(env), detail: 'This Claude Code version does not report sign-in status. Use "Verify with live call" to check.' };
    },
  },
  gemini: {
    displayName: 'Gemini CLI',
    defaultCommand: process.env.SPECWING_GEMINI_CMD ?? 'gemini',
    logins: [
      { id: 'google', label: 'Sign in with Google', args: [], hint: 'Gemini CLI opens. Choose "Login with Google", finish in the browser, then type /quit.' },
    ],
    logout: null,
    apiKey: 'env',
    status: async () => {
      const dir = path.join(home(), '.gemini');
      const accounts = readJson(path.join(dir, 'google_accounts.json'));
      const active = typeof accounts?.active === 'string' ? accounts.active : null;
      if (existsSync(path.join(dir, 'oauth_creds.json'))) return { state: 'signed_in', method: 'Google account', account: active, detail: 'Signed in with Google through Gemini CLI.' };
      const settings = readJson(path.join(dir, 'settings.json'));
      const selected = settings?.security?.auth?.selectedType ?? settings?.selectedAuthType;
      if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) return { state: 'api_key', method: 'API key (environment)', account: null, detail: 'GEMINI_API_KEY is set in the environment.' };
      if (selected === 'vertex-ai') return { state: 'signed_in', method: 'Vertex AI', account: null, detail: 'Gemini CLI is configured for Vertex AI.' };
      return { state: 'signed_out', method: null, account: null, detail: 'Not signed in to Gemini CLI.' };
    },
  },
  antigravity: {
    displayName: 'Google Antigravity',
    defaultCommand: process.env.SPECWING_ANTIGRAVITY_CMD ?? 'antigravity',
    logins: [{ id: 'google', label: 'Sign in with Google', args: [], hint: "Antigravity opens. Complete Google's sign-in, then close it." }],
    logout: null,
    apiKey: null,
    status: async () => ({ state: 'unknown', method: null, account: null, detail: 'Antigravity does not report sign-in status. Use "Verify with live call" after signing in.' }),
  },
};

/** Auth for any connection kind: built-in vendors, or a catalog CLI signed in through its own interactive flow. */
export function authSpec(kind: ProviderKind): AuthSpec | null {
  if (BUILTIN[kind]) return BUILTIN[kind]!;
  const cli = AGENT_CLI_BY_ID[kind];
  if (!cli) return null;
  return {
    displayName: cli.name,
    defaultCommand: cli.command,
    logins: [{ id: 'terminal', label: `Sign in to ${cli.name}`, args: cli.login ?? [], hint: `${cli.name} opens in a terminal. Follow its sign-in, then close the window.` }],
    logout: null,
    apiKey: null,
    status: async () => ({ state: 'unknown', method: null, account: null, detail: `${cli.name} does not report sign-in status. Sign in once, then use "Verify with live call".` }),
  };
}
export const AUTH = new Proxy({} as Record<string, AuthSpec | undefined>, { get: (_t, k: string) => authSpec(k) ?? undefined });

function readJsonText(text: string): any {
  const t = text.trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(t.slice(start, end + 1));
  } catch {
    return null;
  }
}

function claudeEmail(env: Env = {}): string | null {
  const file = env.CLAUDE_CONFIG_DIR ? path.join(env.CLAUDE_CONFIG_DIR, '.claude.json') : path.join(home(), '.claude.json');
  return readJson(file)?.oauthAccount?.emailAddress ?? null;
}

function codexEmail(env: Env = {}): string | null {
  const auth = readJson(path.join(env.CODEX_HOME ?? process.env.CODEX_HOME ?? path.join(home(), '.codex'), 'auth.json'));
  const idToken: string | undefined = auth?.tokens?.id_token;
  if (!idToken || idToken.split('.').length < 2) return null;
  try {
    const claims = JSON.parse(Buffer.from(idToken.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return typeof claims.email === 'string' ? claims.email : null;
  } catch {
    return null;
  }
}

function executable(conn: ProviderConnection, spec: AuthSpec): string[] | null {
  return resolveExecutable(conn.executable ?? spec.defaultCommand);
}

/** Whether this vendor can hold several accounts side by side. */
export function supportsManagedAccounts(kind: ProviderKind): boolean {
  return !!ACCOUNT_HOME_ENV[kind];
}

export async function accountStatus(conn: ProviderConnection, env: Env = {}, opts: { managed?: boolean } = {}): Promise<AccountStatus> {
  const spec = authSpec(conn.kind);
  const base = {
    connectionId: conn.id, kind: conn.kind, checkedAt: nowIso(),
    apiKey: { supported: !!spec?.apiKey && !opts.managed, envVar: API_KEY_ENV[conn.kind] ?? null, saved: hasProviderSecret(conn.kind) },
  };
  if (!spec) {
    return { ...base, state: 'signed_in', method: 'Bundled', account: null, detail: 'The demo fixture needs no account.', canSignIn: false, canSignOut: false };
  }
  const argv = executable(conn, spec);
  if (!argv) {
    return { ...base, state: 'not_installed', method: null, account: null, canSignIn: false, canSignOut: false,
      detail: `${spec.displayName} is not installed on this computer. Install it, or choose its executable.` };
  }
  let s: StatusPart = await spec.status(argv, env).catch((e) => ({ state: 'unknown' as const, method: null, account: null, detail: (e as Error).message }));
  if (s.state === 'signed_out' && base.apiKey.saved && !opts.managed) {
    s = { state: 'api_key', method: 'API key (saved in Specwing)', account: null, detail: `Runs use the ${base.apiKey.envVar} saved in Specwing.` };
  }
  return { ...base, ...s, canSignIn: true, canSignOut: !!spec.logout && (s.state === 'signed_in' || (s.state === 'api_key' && spec.apiKey === 'login')) };
}

/** The argv (and account environment) the main process opens in a visible terminal for the chosen login option. */
export function loginCommand(conn: ProviderConnection, optionId?: string | null, env: Env = {}): { argv: string[]; env: Env; title: string; hint: string } {
  const spec = authSpec(conn.kind);
  if (!spec) throw new Error('This connection does not need a sign-in.');
  const argv = executable(conn, spec);
  if (!argv) throw new Error(`${spec.displayName} is not installed. Install it first, or choose its executable.`);
  const opt = spec.logins.find((o) => o.id === optionId) ?? spec.logins[0]!;
  return { argv: [...argv, ...opt.args], env, title: `Specwing · ${opt.label}`, hint: opt.hint };
}

export function loginOptions(kind: ProviderKind): LoginOption[] {
  return authSpec(kind)?.logins ?? [];
}

export async function signOut(conn: ProviderConnection, env: Env = {}): Promise<void> {
  const spec = authSpec(conn.kind);
  if (!spec?.logout) throw new Error(`Sign out of ${spec?.displayName ?? conn.label} from the vendor's own app.`);
  const argv = executable(conn, spec);
  if (!argv) throw new Error(`${spec.displayName} is not installed.`);
  const r = await quick([...argv, ...spec.logout], env);
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().slice(0, 300) || 'Sign out failed.');
}

/** Codex keeps API keys in its own store: pipe the key to `codex login --with-api-key` on stdin. */
export async function codexApiKeyLogin(conn: ProviderConnection, key: string, env: Env = {}): Promise<void> {
  const argv = resolveExecutable(conn.executable ?? 'codex');
  if (!argv) throw new Error('Codex CLI is not installed.');
  const r = await run([...argv, 'login', '--with-api-key'], { cwd: os.tmpdir(), timeoutMs: 30_000, input: `${key.trim()}\n`, env: { ...process.env, ...env } });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().slice(0, 300) || 'Codex rejected the API key.');
}

// ---------------------------------------------------------------- install

/** The vendor's documented install command, run in a visible terminal. */
export function installCommand(kind: ProviderKind): { argv: string[]; label: string; note: string } | null {
  const cli = AGENT_CLI_BY_ID[kind];
  if (!cli?.install) return null;
  const win = process.platform === 'win32';
  const argv = (win ? cli.install.win : cli.install.unix) ?? (cli.install.npm ? ['npm', 'install', '-g', cli.install.npm] : null);
  if (!argv) return null;
  const note = argv[0] === 'npm' ? 'Needs Node.js 20 or newer (nodejs.org).' : kind === 'claude' ? "Anthropic's native installer. No Node.js needed." : `${cli.maker}'s installer.`;
  return { argv, label: `Install ${cli.name}`, note };
}

// ---------------------------------------------------------------- in-app sign-in (vendor CLIs and GitHub)

export interface LoginSessionView {
  connectionId: string;
  option: string;
  status: 'running' | 'done' | 'failed' | 'needs_terminal' | 'canceled';
  url: string | null;
  code: string | null;
  tail: string[];
  error: string | null;
  startedAt: string;
  accountId: string | null; // managed account being signed in, or null for the system account
}

type Session = LoginSessionView & { child: ChildProcess | null; timer: ReturnType<typeof setTimeout> | null };
const sessions = new Map<string, Session>();
const AUTH_HOSTS = /^(?:auth\.openai\.com|chatgpt\.com|claude\.ai|console\.anthropic\.com|platform\.claude\.com|accounts\.google\.com|github\.com)$/i;
const strip = (t: string) => t.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r/g, '');

export function isAuthUrl(u: string): boolean {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && AUTH_HOSTS.test(url.hostname);
  } catch {
    return false;
  }
}

function view(s: LoginSessionView): LoginSessionView {
  const { connectionId, option, status, url, code, tail, error, startedAt, accountId } = s;
  return { connectionId, option, status, url, code, tail, error, startedAt, accountId };
}

export function loginSession(key: string): LoginSessionView | null {
  const s = sessions.get(key);
  return s ? view(s) : null;
}

export function cancelLogin(key: string): void {
  const s = sessions.get(key);
  if (!s || s.status !== 'running') return;
  s.status = 'canceled';
  if (s.child) killTree(s.child);
}

/** Run a login command inside Specwing and watch its output for the sign-in URL and one-time code. */
export function runInlineLogin(key: string, option: string, argv: string[], env: Env = {}, accountId: string | null = null): LoginSessionView {
  cancelLogin(key);
  const s: Session = { connectionId: key, option, status: 'running', url: null, code: null, tail: [], error: null, startedAt: nowIso(), child: null, timer: null, accountId };
  sessions.set(key, s);
  let out = '';
  let pressedEnter = false;
  try {
    s.child = spawn(argv[0]!, argv.slice(1), {
      cwd: os.homedir(), env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', ...env }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    });
  } catch (e) {
    s.status = 'failed';
    s.error = (e as Error).message;
    return view(s);
  }
  const onData = (b: Buffer) => {
    const t = strip(b.toString('utf8'));
    out = (out + t).slice(-20_000);
    for (const line of t.split('\n').map((l) => l.trim()).filter(Boolean)) s.tail = [...s.tail, line.slice(0, 300)].slice(-8);
    const url = out.match(/https:\/\/[^\s"'<>]+/g)?.find(isAuthUrl);
    if (url) s.url = url.replace(/[.,)]+$/, '');
    const code = out.match(/\b([A-Z0-9]{4}-[A-Z0-9]{4,5})\b/);
    if (code) s.code = code[1]!;
    if (!pressedEnter && /press enter/i.test(t)) {
      pressedEnter = true;
      s.child?.stdin?.write('\n');
    }
  };
  s.child.stdout?.on('data', onData);
  s.child.stderr?.on('data', onData);
  s.timer = setTimeout(() => {
    if (s.status === 'running') {
      s.status = 'failed';
      s.error = 'Sign-in timed out after 10 minutes.';
      if (s.child) killTree(s.child);
    }
  }, 10 * 60_000);
  const finish = (code: number | null, err?: string) => {
    if (s.timer) clearTimeout(s.timer);
    s.child = null;
    if (s.status !== 'running') return;
    if (code === 0) s.status = 'done';
    else if (/raw mode|not a tty|isatty|interactive (?:terminal|mode)|stdin is not/i.test(out + (err ?? ''))) s.status = 'needs_terminal';
    else if (/unknown (?:command|option|argument)|unrecognized|did you mean/i.test(out)) s.status = 'needs_terminal';
    else {
      s.status = 'failed';
      s.error = (err ?? out.trim().split('\n').slice(-2).join(' ')).slice(0, 300) || `Exited with code ${code}`;
    }
  };
  s.child.on('error', (e) => finish(null, e.message));
  s.child.on('close', (c) => finish(c));
  return view(s);
}

/** Vendor login inside Specwing. Falls back to `needs_terminal` when the CLI insists on a TTY. */
export function startInlineLogin(conn: ProviderConnection, optionId: string, env: Env = {}, accountId: string | null = null): LoginSessionView {
  const spec = authSpec(conn.kind);
  const opt = spec?.logins.find((o) => o.id === optionId);
  if (!spec || !opt?.inline) throw new Error('This sign-in runs in a terminal.');
  const argv = executable(conn, spec);
  if (!argv) throw new Error(`${spec.displayName} is not installed.`);
  return runInlineLogin(conn.id, opt.id, [...argv, ...opt.args], env, accountId);
}
