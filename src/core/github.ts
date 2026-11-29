// GitHub through the official GitHub CLI (gh): sign-in status, in-app device sign-in and issue lists.
// Specwing never handles the token; gh stores it in the OS keychain.
import os from 'node:os';
import { run } from './proc.ts';
import { locate } from './locate.ts';
import { cancelLogin, loginSession, runInlineLogin, type LoginSessionView } from './accounts.ts';

export interface GithubStatus {
  installed: boolean;
  signedIn: boolean;
  account: string | null;
  detail: string;
  install: { command: string[]; note: string } | null;
}

export interface GithubIssue {
  number: number;
  title: string;
  url: string;
  labels: string[];
  assignees: string[];
  updatedAt: string;
}

const KEY = 'github';

function gh(): string | null {
  return locate('gh');
}

export function ghInstallCommand(): { command: string[]; note: string } | null {
  if (process.platform === 'win32') return { command: ['winget', 'install', '--id', 'GitHub.cli', '-e', '--source', 'winget'], note: 'Installs the official GitHub CLI with WinGet.' };
  if (process.platform === 'darwin') return { command: ['brew', 'install', 'gh'], note: 'Installs the official GitHub CLI with Homebrew.' };
  return null;
}

export const github = {
  async status(): Promise<GithubStatus> {
    const exe = gh();
    if (!exe) return { installed: false, signedIn: false, account: null, detail: 'GitHub CLI (gh) is not installed. Pull requests and issues need it.', install: ghInstallCommand() };
    const r = await run([exe, 'auth', 'status', '--hostname', 'github.com'], { cwd: os.tmpdir(), timeoutMs: 20_000, env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' } });
    const text = `${r.stdout}\n${r.stderr}`;
    const account = text.match(/Logged in to github\.com (?:account|as) ([A-Za-z0-9-]+)/i)?.[1] ?? null;
    if (r.code === 0 || account) return { installed: true, signedIn: true, account, detail: 'Signed in to github.com through the GitHub CLI.', install: null };
    return { installed: true, signedIn: false, account: null, detail: 'Not signed in. Sign in to import issues and open pull requests.', install: null };
  },

  /** `gh auth login --web`: prints a one-time code and opens github.com/login/device. */
  startLogin(): LoginSessionView {
    const exe = gh();
    if (!exe) throw new Error('Install the GitHub CLI first.');
    return runInlineLogin(KEY, 'web', [exe, 'auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web']);
  },
  session: () => loginSession(KEY),
  cancel: () => cancelLogin(KEY),

  async logout(): Promise<void> {
    const exe = gh();
    if (!exe) return;
    await run([exe, 'auth', 'logout', '--hostname', 'github.com'], { cwd: os.tmpdir(), timeoutMs: 20_000, input: 'y\n' });
  },

  async issues(repo: string, search: string, cwd: string): Promise<GithubIssue[]> {
    const exe = gh();
    if (!exe) throw new Error('Install the GitHub CLI to list issues.');
    const args = ['issue', 'list', '--repo', repo, '--state', 'open', '--limit', '50', '--json', 'number,title,url,labels,assignees,updatedAt'];
    if (search.trim()) args.push('--search', search.trim().slice(0, 200));
    const r = await run([exe, ...args], { cwd, timeoutMs: 30_000, env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' } });
    if (r.code !== 0) {
      const err = (r.stderr || r.stdout).trim();
      throw new Error(/auth|login/i.test(err) ? 'Sign in to GitHub first (Settings → GitHub).' : err.slice(0, 300) || 'Could not list issues.');
    }
    return (JSON.parse(r.stdout || '[]') as any[]).map((i) => ({
      number: Number(i.number), title: String(i.title), url: String(i.url), updatedAt: String(i.updatedAt ?? ''),
      labels: (i.labels ?? []).map((l: any) => String(l.name)), assignees: (i.assignees ?? []).map((a: any) => String(a.login)),
    }));
  },
};
