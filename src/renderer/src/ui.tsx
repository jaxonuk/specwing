import type { ReactNode } from 'react';
import { ROLE_DEFS } from '../../shared/roles';
import type { SpecwingApi } from '../../shared/api';
import { SKILL_CATALOG } from '../../shared/catalog';

export const api: SpecwingApi = (window as unknown as { specwing: SpecwingApi }).specwing;

const PATHS: Record<string, string> = {
  inbox: 'M3 13h4l2 3h6l2-3h4M5 5h14l2 8v6H3v-6z',
  plus: 'M12 5v14M5 12h14',
  repo: 'M6 3h11a2 2 0 0 1 2 2v14H7a2 2 0 0 0-2 2V5a2 2 0 0 1 1-2zM5 19a2 2 0 0 1 2-2h12',
  team: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M17 11a3 3 0 1 0 0-6M22 21v-1a5 5 0 0 0-4-4.9',
  book: 'M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-5a3 3 0 0 0-3 3',
  check: 'M5 12.5l4.5 4.5L19 7',
  x: 'M6 6l12 12M18 6L6 18',
  dot: 'M12 12m-3 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  question: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.5',
  play: 'M8 5l11 7-11 7z',
  pause: 'M8 5v14M16 5v14',
  stop: 'M6 6h12v12H6z',
  retry: 'M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4',
  branch: 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  terminal: 'M4 5h16v14H4zM7 9l3 3-3 3M12 15h5',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 12m-3 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  warn: 'M12 3l10 18H2zM12 10v5M12 18v.5',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  search: 'M11 11m-7 0a7 7 0 1 0 14 0 7 7 0 1 0-14 0M21 21l-5-5',
  comment: 'M4 5h16v11H9l-5 4z',
  clock: 'M12 12m-9 0a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 7v5l3 2',
  studio: 'M3 21V9l9-6 9 6v12M3 21h18M9 21v-5h6v5M7 12h2M15 12h2',
  sparkle: 'M12 3l1.8 4.6 4.7 1.8-4.7 1.8L12 16l-1.8-4.8-4.7-1.8 4.7-1.8zM19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  bug: 'M8 9h8v6a4 4 0 0 1-8 0zM9 9V7a3 3 0 0 1 6 0v2M4 12h4M16 12h4M5 7l3 2M19 7l-3 2M5 18l3-2M19 18l-3-2',
  layout: 'M3 4h18v16H3zM3 9h18M9 9v11',
  palette: 'M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.5-1.6 0-.9-.6-1.4-.6-2.2 0-.9.7-1.6 1.6-1.6H17a4 4 0 0 0 4-4c0-4.7-4-8.6-9-8.6zM7.5 11.5h.01M10 7.5h.01M15 7.5h.01',
  film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4',
  key: 'M14 10a4 4 0 1 0-3.9 4.9L8 17H6v2H4v2H2v-3l6.1-6.1A4 4 0 0 0 14 10zM15.5 8.5h.01',
  login: 'M10 17l5-5-5-5M15 12H3M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5',
  pen: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01',
  megaphone: 'M3 10v4h4l7 4V6L7 10zM17 9a4 4 0 0 1 0 6M7 14l1 5h2',
  flask: 'M9 3h6M10 3v6L4 19a1.5 1.5 0 0 0 1.3 2h13.4A1.5 1.5 0 0 0 20 19l-6-10V3M7 15h10',
  refresh: 'M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3M18 3v4h-4M6 21v-4h4',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  globe: 'M12 12m-9 0a9 9 0 1 0 18 0 9 9 0 1 0-18 0M3 12h18M12 3c2.5 2.7 3.5 5.7 3.5 9s-1 6.3-3.5 9c-2.5-2.7-3.5-5.7-3.5-9s1-6.3 3.5-9',
  plug: 'M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0zM12 17v5',
  folder: 'M3 6h6l2 2h10v11H3z',
  menu: 'M4 7h16M4 12h16M4 17h16',
  chevron: 'M9 6l6 6-6 6',
  sun: 'M12 12m-4 0a4 4 0 1 0 8 0 4 4 0 1 0-8 0M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  'chevron-down': 'M6 9l6 6 6-6',
  agent: 'M12 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM5 22v-3a7 7 0 0 1 14 0v3M9 14h6',
  send: 'M4 12l16-8-6 16-2-7z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  cpu: 'M7 7h10v10H7zM10 10h4v4h-4zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4',
  keyboard: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10',
  maximize: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
};

/** The Specwing wing: three vanes sharing one root (brand kit logo/specwing-mark). */
export const WING_PATH =
  'M0 73.5C11.2 53.5 29.4 35.1 53.6 24.5C63.5 20.1 76.1 15.7 120 0L102.2 26.2C82.1 32.5 61.1 38.4 47.1 44.3C33.6 50 22.1 58 13.1 68C24.9 59.2 38.7 51.4 54.7 45.6C66.8 41.2 82.6 37.1 112.5 30.5L96.2 50.2C80.4 53.2 65.8 55.2 51.2 58.4C38.2 61.2 25.9 66.7 15.6 74.5C29.5 67.8 46.7 62.7 64.4 60.4L109.8 55.3L84.4 77.9L29.9 78.1L22.2 87.8H4.3Q0 87.8 0 83.4Z';
const CLIP = {
  top: 'M-10 -10H130V30.5H112.5C82.6 37.1 66.8 41.2 54.7 45.6C38.7 51.4 24.9 59.2 13.1 68L0 73.5L-10 77.7Z',
  middle: 'M13.1 68C24.9 59.2 38.7 51.4 54.7 45.6C66.8 41.2 82.6 37.1 112.5 30.5H130V50.2H96.2C80.4 53.2 65.8 55.2 51.2 58.4C38.2 61.2 25.9 66.7 15.6 74.5Z',
  base: 'M-10 77.7L0 73.5L13.1 68L15.6 74.5C25.9 66.7 38.2 61.2 51.2 58.4C65.8 55.2 80.4 53.2 96.2 50.2H130V100H-10Z',
};

export function Wing({ size = 20, color = 'var(--cobalt)', className }: { size?: number; color?: string; className?: string }) {
  return (
    <svg className={className} width={size} height={(size * 88) / 120} viewBox="0 0 120 88" aria-hidden="true">
      <path d={WING_PATH} fill={color} />
    </svg>
  );
}

/** Loading indicator: the three vanes brighten in turn (agents at work). */
export function WingSpinner({ size = 40, label }: { size?: number; label?: string }) {
  const uid = `ws${size}`;
  return (
    <span className="wing-spinner" role="status" aria-label={label ?? 'Loading'}>
      <svg width={size} height={(size * 88) / 120} viewBox="0 0 120 88" aria-hidden="true">
        <defs>
          {(['base', 'middle', 'top'] as const).map((k) => <clipPath key={k} id={`${uid}-${k}`}><path d={CLIP[k]} /></clipPath>)}
        </defs>
        {(['base', 'middle', 'top'] as const).map((k, i) => (
          <path key={k} d={WING_PATH} fill="var(--cobalt)" clipPath={`url(#${uid}-${k})`} className="vane" style={{ animationDelay: `${i * 0.18}s` }} />
        ))}
      </svg>
      {label && <span>{label}</span>}
    </span>
  );
}

export const ROLE_COLOR: Record<string, string> = Object.fromEntries(ROLE_DEFS.map((r) => [r.id, r.color]));
export const ROLE_LABEL: Record<string, string> = Object.fromEntries(ROLE_DEFS.map((r) => [r.id, r.label]));

export function initials(name: string) {
  const parts = name.replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

export function Chip(props: { on?: boolean; onClick?: () => void; children: ReactNode; title?: string; tone?: 'default' | 'warn' | 'cobalt'; disabled?: boolean; icon?: string }) {
  return (
    <button type="button" className={`chip ${props.on ? 'on' : ''} chip-${props.tone ?? 'default'}`} onClick={props.onClick} title={props.title} disabled={props.disabled} aria-pressed={props.on}>
      {props.icon && <Icon name={props.icon} size={12} />}
      {props.children}
    </button>
  );
}

export function cleanError(e: unknown) {
  return ((e as Error)?.message ?? String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

export function ago(iso: string | null | undefined) {
  if (!iso) return '';
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function Icon({ name, size = 16, className }: { name: keyof typeof PATHS | string; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name] ?? PATHS.dot} />
    </svg>
  );
}

export const STATUS_TEXT: Record<string, string> = {
  queued: 'Queued', reading: 'Reading repository', defining: 'Defining acceptance', awaiting_decision: 'Needs your decision',
  planning: 'Planning', implementing: 'Implementing', verifying: 'Verifying', repairing: 'Repairing', reviewing: 'Reviewing',
  delivering: 'Delivering', delivered: 'Delivered', blocked: 'Blocked', paused: 'Paused', interrupted: 'Interrupted', failed: 'Failed', canceled: 'Canceled',
};

export function statusTone(s: string): 'work' | 'decision' | 'done' | 'bad' | 'idle' {
  if (s === 'awaiting_decision' || s === 'blocked' || s === 'interrupted' || s === 'paused') return 'decision';
  if (s === 'delivered') return 'done';
  if (s === 'failed') return 'bad';
  if (s === 'canceled') return 'idle';
  return 'work';
}

export function StatusPill({ status }: { status: string }) {
  const tone = statusTone(status);
  const icon = tone === 'done' ? 'check' : tone === 'decision' ? 'question' : tone === 'bad' ? 'x' : tone === 'idle' ? 'stop' : 'dot';
  return (
    <span className={`pill pill-${tone}`}>
      <Icon name={icon} size={12} className={tone === 'work' ? 'spin-soft' : undefined} />
      {STATUS_TEXT[status] ?? status}
    </span>
  );
}

export const RESULT_TEXT: Record<string, string> = { passed: 'Passed', failed: 'Failed', unverified: 'Unverified', accepted_manually: 'Accepted manually' };

export function ResultBadge({ result }: { result: string }) {
  const icon = result === 'passed' ? 'check' : result === 'failed' ? 'x' : result === 'accepted_manually' ? 'check' : 'warn';
  return (
    <span className={`result result-${result}`}>
      <Icon name={icon} size={12} />
      {RESULT_TEXT[result] ?? result}
    </span>
  );
}

export function Button(props: {
  children: ReactNode; onClick?: () => void; kind?: 'primary' | 'ghost' | 'danger' | 'default'; icon?: string; disabled?: boolean; title?: string; type?: 'button' | 'submit'; small?: boolean;
}) {
  return (
    <button type={props.type ?? 'button'} className={`btn btn-${props.kind ?? 'default'}${props.small ? ' btn-sm' : ''}`} onClick={props.onClick} disabled={props.disabled} title={props.title}>
      {props.icon && <Icon name={props.icon} size={14} />}
      <span>{props.children}</span>
    </button>
  );
}

export function short(sha: string | null | undefined, n = 7) {
  return sha ? sha.slice(0, n) : '—';
}

export function elapsed(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function timeOf(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
}

export const TARGET_TEXT: Record<string, string> = { pull_request: 'Prepare pull request', local_patch: 'Local patch (offline)', staging: 'Deliver to staging' };

/** Friendly name for an installed skill: the catalog title when we know it, else its SKILL.md name. */
export function skillLabel(s: { id: string; name: string }) {
  return SKILL_CATALOG.find((c) => c.id === s.id)?.name ?? s.name;
}
