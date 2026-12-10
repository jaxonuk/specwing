import type { RoleId, Worker } from './types.ts';
import { ROLE_BY_ID, ROLE_DEFS, PIPELINE_ROLES, SQUADS } from '../shared/roles.ts';

/** Role templates for every role in the catalog (see src/shared/roles.ts). */
export const ROLE_TEMPLATES: Record<RoleId, { name: string; instructions: string; operations: string[] }> = Object.fromEntries(
  ROLE_DEFS.map((r) => [r.id, { name: r.label, instructions: r.instructions, operations: r.operations }]),
) as Record<RoleId, { name: string; instructions: string; operations: string[] }>;

function workerFor(role: RoleId, connectionId: string, id: string, name: string): Worker {
  const def = ROLE_BY_ID[role]!;
  return {
    id, name, role, instructions: def.instructions, connectionId, model: null, active: true, archived: false,
    operations: [...def.operations], projectScope: null, version: 1,
  };
}

/** The first-run team: one agent per pipeline role. Studio roles are hired as squads. */
export function defaultTeam(connectionId: string): Worker[] {
  return PIPELINE_ROLES.map((role) => workerFor(role, connectionId, `wrk_default_${role}`, ROLE_TEMPLATES[role]!.name));
}

/** Workers for a list of roles (repeats allowed), named so they read well in the Studio. Skips names already taken. */
export function rolesWorkers(roles: RoleId[], connectionId: string, taken: Set<string>): Worker[] {
  const stamp = Date.now().toString(36);
  const count = new Map<RoleId, number>();
  return roles.map((role, i) => {
    const def = ROLE_BY_ID[role];
    if (!def) throw new Error(`Unknown role "${role}".`);
    count.set(role, (count.get(role) ?? 0) + 1);
    const name = def.names.find((n) => !taken.has(n)) ?? `${def.title} ${count.get(role)}`;
    taken.add(name);
    return workerFor(role, connectionId, `wrk_${role}_${stamp}${i}`, name);
  });
}

/** Workers for a ready-made squad (see SQUADS). */
export function squadWorkers(squadId: string, connectionId: string, taken: Set<string>): Worker[] {
  const squad = SQUADS.find((s) => s.id === squadId);
  if (!squad) throw new Error(`Unknown squad "${squadId}".`);
  return rolesWorkers(squad.roles, connectionId, taken);
}

const REQUIRED_OPS: Partial<Record<RoleId, string[]>> = {
  analyst: ['read'],
  project_manager: ['read'],
  developer: ['write'],
  qa: ['read'],
  reviewer: ['review'],
  reporter: ['read'],
};

/** Report capability mismatches before a job starts. */
export function capabilityMismatch(w: Worker, role: RoleId, projectId: string): string | null {
  if (!w.active) return `${w.name} is paused.`;
  if (w.archived) return `${w.name} is archived.`;
  if (w.projectScope && !w.projectScope.includes(projectId)) return `${w.name} is not scoped to this project.`;
  const missing = (REQUIRED_OPS[role] ?? ['read']).filter((op) => !w.operations.includes(op));
  if (missing.length) return `${w.name} cannot act as ${ROLE_BY_ID[role]?.label ?? role}: missing ${missing.join(', ')} permission.`;
  return null;
}
