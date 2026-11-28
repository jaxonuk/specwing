import { randomBytes, createHash } from 'node:crypto';
import { realpathSync, existsSync } from 'node:fs';
import path from 'node:path';

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${randomBytes(5).toString('hex')}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function sha256(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Stable key for an external effect so retries after a crash find the original. */
export function effectKey(taskId: string, kind: string, extra = ''): string {
  return `${kind}:${taskId}${extra ? ':' + extra : ''}`;
}

export function slugify(text: string, max = 40): string {
  const s = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
  return s || 'task';
}

/** Derive an editable title from a free-text brief. */
export function deriveTitle(brief: string): string {
  const first = brief.split(/(?<=[.!?])\s|\n/)[0]?.trim() ?? brief.trim();
  const t = first.replace(/[.!?]+$/, '');
  return t.length > 70 ? t.slice(0, 67).trimEnd() + '…' : t || 'Untitled task';
}

const SECRET_PATTERNS: RegExp[] = [
  /\b(gh[pousr]_[A-Za-z0-9]{20,})\b/g,
  /\b(github_pat_[A-Za-z0-9_]{20,})\b/g,
  /\b(sk-[A-Za-z0-9_-]{20,})\b/g,
  /\b(AIza[0-9A-Za-z_-]{30,})\b/g,
  /\b(xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
  /(Bearer\s+)[A-Za-z0-9._~+/-]{16,}=*/gi,
  /((?:api[_-]?key|token|secret|password|passwd)\s*[:=]\s*)["']?[^\s"']{6,}/gi,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
];

/** Redact likely credentials before anything is persisted or sent to a model. */
export function redact(text: string): string {
  let out = text;
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, (m, p1) => {
      if (typeof p1 === 'string' && /[:=]\s*$|Bearer\s+$/i.test(p1)) return `${p1}[REDACTED]`;
      return '[REDACTED]';
    });
  }
  return out;
}

/** Keep the head and tail of large output within a byte budget. */
export function clip(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const half = Math.floor((maxChars - 40) / 2);
  return `${text.slice(0, half)}\n… [${text.length - 2 * half} characters omitted] …\n${text.slice(-half)}`;
}

/**
 * Resolve `candidate` and verify it stays inside `root` after following symlinks.
 * Returns the resolved path or throws.
 */
export function assertInside(root: string, candidate: string): string {
  const realRoot = realpathSync(root);
  const abs = path.resolve(realRoot, candidate);
  let probe = abs;
  // Walk up to the nearest existing ancestor so new files can be checked too.
  while (!existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  const realProbe = realpathSync(probe);
  const rest = path.relative(probe, abs);
  const finalPath = path.join(realProbe, rest);
  const rel = path.relative(realRoot, finalPath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Path escapes the allowed root: ${candidate}`);
  }
  return finalPath;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Exponential backoff with a hard ceiling, for bounded polling. */
export async function poll<T>(
  fn: () => Promise<T | null>,
  opts: { timeoutMs: number; initialMs?: number; maxMs?: number; signal?: AbortSignal },
): Promise<T | null> {
  const deadline = Date.now() + opts.timeoutMs;
  let wait = opts.initialMs ?? 250;
  while (Date.now() < deadline) {
    if (opts.signal?.aborted) return null;
    const v = await fn();
    if (v !== null) return v;
    await sleep(Math.min(wait, Math.max(0, deadline - Date.now())));
    wait = Math.min(wait * 2, opts.maxMs ?? 4000);
  }
  return null;
}
