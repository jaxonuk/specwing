// The office: the manager conversation, the workspace profile, office packs and per-member memory.
// Shared by the coordinator (routing, storage) and the renderer (setup, office view, Needs you board).
// No Node imports: this file is bundled into the renderer too.
import { BUILTIN_DEPARTMENTS, BUILTIN_ROLES, DEPARTMENTS, ROLE_BY_ID, ROLE_DEFS, type DepartmentDef, type RoleDef, type RoleId } from './roles.ts';

/** What kind of work this workspace does. Picks the suggested starter team (office pack). */
export type WorkspaceKind = 'software' | 'creative' | 'marketing' | 'data' | 'general' | (string & {});

export interface WorkspaceProfile {
  name: string; // e.g. "Northwind Studio"
  kind: WorkspaceKind;
  owner: string; // how the manager addresses the owner
  about: string; // one or two lines about the business or product, given to every agent
  setupDone: boolean;
}

export const EMPTY_WORKSPACE: WorkspaceProfile = { name: '', kind: 'general', owner: '', about: '', setupDone: false };

export interface OfficePack {
  kind: WorkspaceKind;
  label: string;
  blurb: string;
  icon: string;
  roles: RoleId[];
  custom?: boolean;
}

/** Suggested starter teams. The owner picks who actually joins: nobody is hired automatically. */
export const OFFICE_PACKS: OfficePack[] = [
  { kind: 'software', label: 'Software product', blurb: 'Ship features and fixes from a plain-language request.', icon: 'cpu', roles: ['analyst', 'developer', 'qa', 'reviewer', 'designer'] },
  { kind: 'creative', label: 'Creative studio', blurb: 'Brand, UI, graphics, motion and video.', icon: 'palette', roles: ['designer', 'graphic', 'motion', 'writer'] },
  { kind: 'marketing', label: 'Marketing & content', blurb: 'Landing pages, posts, launch videos and the numbers.', icon: 'megaphone', roles: ['writer', 'graphic', 'motion', 'data'] },
  { kind: 'data', label: 'Data & research', blurb: 'Analysis, charts, reports and write-ups.', icon: 'chart', roles: ['data', 'writer', 'developer'] },
  { kind: 'general', label: 'A bit of everything', blurb: 'A small all-round team. Hire more any time.', icon: 'sparkle', roles: ['designer', 'writer', 'developer', 'data'] },
];
const BUILTIN_PACKS: OfficePack[] = OFFICE_PACKS.map((p) => ({ ...p, roles: [...p.roles] }));

/**
 * The owner's customizations, stored once per install and applied on both sides.
 * Each entry either overrides a built-in (same id) or adds a new one (custom: true).
 */
export interface StudioCatalog {
  departments: Partial<DepartmentDef>[];
  roles: Partial<RoleDef>[];
  packs: Partial<OfficePack>[]; // use cases: a kind of work and its starter team
}
export const EMPTY_CATALOG: StudioCatalog = { departments: [], roles: [], packs: [] };

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 20);
export const newCustomId = (prefix: string, label: string, taken: string[]) => {
  const base = `${prefix}_${slug(label) || 'x'}`;
  let id = base;
  for (let i = 2; taken.includes(id); i++) id = `${base}_${i}`;
  return id;
};

const replaceAll = <T>(target: T[], items: T[]) => target.splice(0, target.length, ...items);

/** Rebuild the live catalog (DEPARTMENTS, ROLE_DEFS, ROLE_BY_ID, OFFICE_PACKS) from the built-ins plus the owner's changes. */
export function applyCatalog(c: StudioCatalog | null | undefined) {
  const cat = c ?? EMPTY_CATALOG;
  const depts = BUILTIN_DEPARTMENTS.map((d) => ({ ...d }));
  for (const o of cat.departments ?? []) {
    if (!o?.id) continue;
    const at = depts.find((d) => d.id === o.id);
    if (at) Object.assign(at, clean(o), { id: at.id, custom: false });
    else if (o.label) depts.push({ id: o.id, label: o.label, blurb: o.blurb ?? '', color: o.color ?? '#94a3b8', hidden: !!o.hidden, custom: true });
  }
  const roles = BUILTIN_ROLES.map((r) => ({ ...r, operations: [...r.operations], skills: [...r.skills], mcp: [...r.mcp], names: [...r.names] }));
  for (const o of cat.roles ?? []) {
    if (!o?.id) continue;
    const at = roles.find((r) => r.id === o.id);
    if (at) Object.assign(at, clean(o), { id: at.id, pipeline: at.pipeline, custom: false, department: at.id === 'manager' ? 'office' : o.department ?? at.department });
    else if (o.label) {
      roles.push({
        id: o.id, label: o.label, title: o.title || o.label, department: depts.some((d) => d.id === o.department) ? o.department! : 'creative',
        color: o.color ?? '#94a3b8', pipeline: false, instructions: o.instructions ?? '', operations: o.operations ?? ['read', 'write', 'run_commands', 'network', 'mcp'],
        skills: o.skills ?? [], mcp: o.mcp ?? [], names: o.names ?? [], blurb: o.blurb ?? '', keywords: o.keywords ?? [], hidden: !!o.hidden, custom: true,
      });
    }
  }
  replaceAll(DEPARTMENTS, depts);
  replaceAll(ROLE_DEFS, roles);
  for (const k of Object.keys(ROLE_BY_ID)) delete (ROLE_BY_ID as Record<string, RoleDef>)[k];
  for (const r of roles) (ROLE_BY_ID as Record<string, RoleDef>)[r.id] = r;
  const packs = BUILTIN_PACKS.map((p) => ({ ...p, roles: [...p.roles] }));
  for (const o of cat.packs ?? []) {
    if (!o?.kind) continue;
    const at = packs.find((p) => p.kind === o.kind);
    if (at) Object.assign(at, clean(o), { kind: at.kind, custom: false });
    else if (o.label) packs.push({ kind: o.kind, label: o.label, blurb: o.blurb ?? '', icon: o.icon ?? 'sparkle', roles: o.roles ?? [], custom: true });
  }
  for (const p of packs) p.roles = p.roles.filter((r) => r in ROLE_BY_ID);
  replaceAll(OFFICE_PACKS, packs);
}

/** Drop undefined fields so a partial override never blanks a built-in value. */
function clean<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)) as Partial<T>;
}

/** A work item the manager handed to a team member. */
export interface Handoff {
  workerId: string;
  workerName: string;
  title: string;
  jobId: string | null;
  error: string | null;
}

export interface OfficeAsk {
  question: string;
  choices: string[];
  answer: string | null;
}

export interface OfficeMessage {
  id: string;
  at: string;
  from: 'owner' | 'manager' | 'system';
  text: string;
  projectId: string | null;
  pending: boolean; // the manager is still thinking
  handoffs: Handoff[];
  ask: OfficeAsk | null;
  simulated: boolean;
}

export interface OfficeState {
  managerId: string | null;
  workspace: WorkspaceProfile;
  thread: OfficeMessage[];
  memory: Record<string, string[]>; // workerId → short lasting notes
  reviewed: string[]; // job ids the owner has seen on the Needs you board
  catalog: StudioCatalog;
}

/** Words that point at a role, for routing without a live manager (demo fixture) and as a fallback. */
export const ROUTING_HINTS: { role: RoleId; words: string[] }[] = [
  { role: 'motion', words: ['video', 'animation', 'animate', 'motion', 'short', 'reel', 'tiktok', 'gif', 'remotion', 'clip', 'phim', 'hoạt hình', 'dựng'] },
  { role: 'graphic', words: ['logo', 'poster', 'banner', 'icon', 'brand', 'thumbnail', 'social image', 'flyer', 'illustration', 'ảnh bìa', 'thương hiệu', 'đồ họa'] },
  { role: 'designer', words: ['design', 'ui', 'ux', 'screen', 'mockup', 'layout', 'landing', 'page', 'figma', 'giao diện', 'màn hình', 'thiết kế'] },
  { role: 'writer', words: ['write', 'copy', 'blog', 'post', 'article', 'docs', 'documentation', 'email', 'release notes', 'readme', 'caption', 'viết', 'bài', 'nội dung', 'tài liệu'] },
  { role: 'data', words: ['data', 'analy', 'chart', 'report', 'spreadsheet', 'excel', 'csv', 'metric', 'numbers', 'dữ liệu', 'phân tích', 'biểu đồ', 'báo cáo', 'số liệu'] },
  { role: 'qa', words: ['test', 'qa', 'verify', 'playwright', 'e2e', 'kiểm thử'] },
  { role: 'reviewer', words: ['review', 'audit', 'check the code', 'đánh giá code', 'review code'] },
  { role: 'devops', words: ['deploy', 'ci', 'pipeline', 'release', 'docker', 'build', 'server', 'triển khai'] },
  { role: 'analyst', words: ['requirement', 'spec', 'acceptance', 'user story', 'yêu cầu', 'đặc tả'] },
  { role: 'developer', words: ['code', 'bug', 'fix', 'feature', 'implement', 'refactor', 'api', 'function', 'error', 'crash', 'lỗi', 'sửa', 'tính năng', 'lập trình'] },
];

/** The roles a request most likely needs, best first. */
export function guessRoles(text: string): RoleId[] {
  const t = ` ${text.toLowerCase()} `;
  const hints = [
    ...ROUTING_HINTS,
    ...ROLE_DEFS.filter((r) => r.keywords?.length).map((r) => ({ role: r.id, words: r.keywords!.map((k) => k.toLowerCase().trim()).filter(Boolean) })),
  ];
  const merged = new Map<RoleId, number>();
  for (const h of hints) merged.set(h.role, (merged.get(h.role) ?? 0) + h.words.filter((w) => t.includes(w)).length * (ROLE_BY_ID[h.role]?.custom ? 2 : 1));
  const scored = [...merged].map(([role, n]) => ({ role, n })).filter((x) => x.n > 0);
  scored.sort((a, b) => b.n - a.n);
  return scored.map((x) => x.role);
}
