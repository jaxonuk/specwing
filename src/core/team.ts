import type { RoleId, Worker } from './types.ts';

export const ROLE_TEMPLATES: Record<RoleId, { name: string; instructions: string; operations: string[] }> = {
  analyst: {
    name: 'Analyst',
    instructions:
      'Read the ticket and the repository. Write a short list of observable behaviors with stable IDs (AC-1, AC-2, …) and the evidence that would prove each. Resolve technical details from code. Ask at most one question, only when the answer changes what ships.',
    operations: ['read'],
  },
  project_manager: {
    name: 'Project Manager',
    instructions: 'Choose the smallest set of workers and steps needed for this ticket. Keep the plan with the ticket.',
    operations: ['read'],
  },
  developer: {
    name: 'Developer',
    instructions:
      'Make the smallest task-specific change that satisfies the acceptance list. Follow project conventions. Add or update tests. Do not edit specwing.json or CI workflows.',
    operations: ['read', 'write'],
  },
  qa: {
    name: 'QA Engineer',
    instructions:
      'Make sure every acceptance criterion has evidence at the candidate revision: tests, and browser flows in tests/e2e/*.flow.json for anything a shopper sees.',
    operations: ['read', 'write', 'run_checks'],
  },
  reviewer: {
    name: 'Code Reviewer',
    instructions:
      'Review the diff against the original ticket, acceptance list, tests and code conventions. Report only actionable findings tied to a file and line. Say "No blocking findings" when there are none.',
    operations: ['read', 'review'],
  },
  reporter: {
    name: 'Delivery Reporter',
    instructions: 'Summarize what changed, how it was verified, what remains open and the next action, using only stored evidence.',
    operations: ['read', 'report'],
  },
};

export function defaultTeam(connectionId: string): Worker[] {
  return (Object.keys(ROLE_TEMPLATES) as RoleId[]).map((role) => ({
    id: `wrk_default_${role}`,
    name: ROLE_TEMPLATES[role].name,
    role,
    instructions: ROLE_TEMPLATES[role].instructions,
    connectionId,
    model: null,
    active: true,
    archived: false,
    operations: ROLE_TEMPLATES[role].operations,
    projectScope: null,
    version: 1,
  }));
}

const REQUIRED_OPS: Record<RoleId, string[]> = {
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
  const missing = REQUIRED_OPS[role].filter((op) => !w.operations.includes(op));
  if (missing.length) return `${w.name} cannot act as ${ROLE_TEMPLATES[role].name}: missing ${missing.join(', ')} permission.`;
  return null;
}
