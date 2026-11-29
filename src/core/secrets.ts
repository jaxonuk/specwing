// Per-provider run context held in memory: API keys (handed over by the Electron main process, which
// keeps them encrypted with the OS keychain), the active managed account's config folder, and any
// extra command-line arguments the owner added in Settings → Agents.
import type { ProviderKind } from './types.ts';

/** Which environment variable each vendor CLI reads its API key from. Codex stores keys itself (codex login --with-api-key). */
export const API_KEY_ENV: Partial<Record<ProviderKind, string>> = {
  claude: 'ANTHROPIC_API_KEY',
  gemini: 'GEMINI_API_KEY',
};

/** The variable that points a CLI at a different config folder, which is how one machine holds several accounts. */
export const ACCOUNT_HOME_ENV: Partial<Record<ProviderKind, string>> = {
  claude: 'CLAUDE_CONFIG_DIR',
  codex: 'CODEX_HOME',
  copilot: 'COPILOT_HOME',
};

const keys = new Map<ProviderKind, string>();
const accountEnv = new Map<ProviderKind, Record<string, string>>();
const extra = new Map<ProviderKind, string[]>();

export function setProviderSecrets(next: Partial<Record<string, string>>): void {
  keys.clear();
  for (const [k, v] of Object.entries(next ?? {})) {
    if (typeof v === 'string' && v.trim() && API_KEY_ENV[k as ProviderKind]) keys.set(k as ProviderKind, v.trim());
  }
}

export function hasProviderSecret(kind: ProviderKind): boolean {
  return keys.has(kind);
}

export function setAccountEnv(kind: ProviderKind, env: Record<string, string>): void {
  if (Object.keys(env).length) accountEnv.set(kind, env);
  else accountEnv.delete(kind);
}

export function getAccountEnv(kind: ProviderKind): Record<string, string> {
  return accountEnv.get(kind) ?? {};
}

export function setExtraArgs(kind: ProviderKind, args: string[]): void {
  if (args.length) extra.set(kind, args);
  else extra.delete(kind);
}

export function extraArgs(kind: ProviderKind): string[] {
  return extra.get(kind) ?? [];
}

/** Extra environment for one provider run. Empty when the owner signs in with the vendor's own flow and the system account. */
export function providerEnv(kind: ProviderKind): Record<string, string> {
  const env: Record<string, string> = { ...getAccountEnv(kind) };
  const name = API_KEY_ENV[kind];
  const key = keys.get(kind);
  if (name && key) env[name] = key;
  if (kind === 'gemini') env.GEMINI_CLI_TRUST_WORKSPACE = 'true'; // worktrees are fresh folders; skip the trust prompt
  return env;
}

export function maskKey(key: string): string {
  const k = key.trim();
  return k.length <= 10 ? '••••' : `${k.slice(0, 6)}…${k.slice(-4)}`;
}

/** Split a user-entered argument string the way a shell would (quotes group words; no expansion). */
export function splitArgs(line: string): string[] {
  const out: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) out.push(m[1] ?? m[2] ?? m[3]!);
  return out.slice(0, 40);
}
