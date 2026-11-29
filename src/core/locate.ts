// Find vendor CLIs the way a user's own terminal would.
// A GUI app inherits PATH from the moment Explorer started, so a CLI installed afterwards (or by
// an installer that only edits the registry, like Claude Code's native installer) is invisible to
// it. We re-read PATH from the registry and also look in the folders installers commonly use.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { which } from './proc.ts';

let lastRefresh = 0;

function regPath(key: string): string {
  const r = spawnSync('reg', ['query', key, '/v', 'Path'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
  const m = (r.stdout ?? '').match(/\bPath\s+REG(?:_EXPAND)?_SZ\s+(.*)$/im);
  return m ? m[1]!.trim() : '';
}

const expand = (s: string) => s.replace(/%([^%]+)%/g, (_, v: string) => process.env[v] ?? process.env[v.toUpperCase()] ?? `%${v}%`);

/** Merge the machine and user PATH from the registry into this process (Windows only, at most every 10 s). */
export function refreshSystemPath(force = false): void {
  if (process.platform !== 'win32') return;
  if (!force && Date.now() - lastRefresh < 10_000) return;
  lastRefresh = Date.now();
  const fresh = [regPath('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'), regPath('HKCU\\Environment')]
    .flatMap((p) => expand(p).split(';'))
    .map((d) => d.trim())
    .filter(Boolean);
  const current = (process.env.PATH ?? process.env.Path ?? '').split(';').filter(Boolean);
  const seen = new Set(current.map((d) => d.toLowerCase()));
  const merged = [...current, ...fresh.filter((d) => !seen.has(d.toLowerCase()) && (seen.add(d.toLowerCase()), true))].join(';');
  process.env.PATH = merged;
  if (process.env.Path !== undefined) process.env.Path = merged;
}

/** Folders that installers for Node CLIs and the vendors' native installers commonly use. */
export function commonBinDirs(): string[] {
  const home = os.homedir();
  const env = process.env;
  const dirs: string[] = [];
  if (process.platform === 'win32') {
    const appData = env.APPDATA ?? path.join(home, 'AppData', 'Roaming');
    const local = env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local');
    dirs.push(
      path.join(home, '.local', 'bin'), // Claude Code native installer
      path.join(appData, 'npm'), // npm i -g
      path.join(local, 'pnpm'),
      path.join(home, '.bun', 'bin'),
      path.join(home, 'scoop', 'shims'),
      path.join(local, 'Microsoft', 'WinGet', 'Links'),
      path.join(local, 'Volta', 'bin'),
      path.join(env.ProgramFiles ?? 'C:\\Program Files', 'nodejs'),
      path.join(home, '.claude', 'local'),
      path.join(local, 'Programs', 'Antigravity', 'bin'),
    );
    if (env.NVM_SYMLINK) dirs.push(env.NVM_SYMLINK);
  } else {
    dirs.push(
      path.join(home, '.local', 'bin'), path.join(home, '.claude', 'local'), '/opt/homebrew/bin', '/usr/local/bin',
      path.join(home, '.npm-global', 'bin'), path.join(home, '.bun', 'bin'), path.join(home, '.volta', 'bin'), path.join(home, '.antigravity', 'bin'),
    );
    const nvm = path.join(home, '.nvm', 'versions', 'node');
    try {
      for (const v of readdirSync(nvm).sort().reverse()) dirs.push(path.join(nvm, v, 'bin'));
    } catch {
      /* no nvm */
    }
  }
  return dirs.filter((d) => existsSync(d));
}

/** Claude Code copies that ship inside the Claude desktop app (newest version first). */
function desktopClaudeCode(): string | null {
  const home = os.homedir();
  const roots = process.platform === 'win32'
    ? [path.join(process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming'), 'Claude', 'claude-code')]
    : process.platform === 'darwin' ? [path.join(home, 'Library', 'Application Support', 'Claude', 'claude-code')] : [path.join(home, '.config', 'Claude', 'claude-code')];
  const bin = process.platform === 'win32' ? 'claude.exe' : 'claude';
  for (const root of roots) {
    try {
      const versions = readdirSync(root).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const v of versions) {
        for (const p of [path.join(root, v, bin), path.join(root, v, 'bin', bin)]) if (existsSync(p)) return p;
      }
    } catch {
      /* not installed */
    }
  }
  return null;
}

/** which(), after refreshing PATH, then the common install folders, then vendor-specific spots. */
export function locate(name: string): string | null {
  if (path.isAbsolute(name)) return existsSync(name) ? name : null;
  refreshSystemPath();
  return which(name) ?? which(name, commonBinDirs().join(path.delimiter)) ?? (name === 'claude' ? desktopClaudeCode() : null);
}
