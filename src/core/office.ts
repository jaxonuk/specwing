// The office manager: turns an owner's message into a reply, hand-offs to team members and, when needed, one question.
// Pure functions only; the Coordinator runs the manager agent and dispatches the hand-offs as agent jobs.
import type { Worker } from './types.ts';
import { ROLE_BY_ID, DEPARTMENTS } from '../shared/roles.ts';
import { guessRoles, type OfficeMessage, type WorkspaceProfile } from '../shared/office.ts';

export interface RoutePlan {
  reply: string;
  assignments: { workerId: string; title: string; brief: string }[];
  ask: { question: string; choices: string[] } | null;
}

const dept = (w: Worker) => DEPARTMENTS.find((d) => d.id === ROLE_BY_ID[w.role]?.department)?.label ?? '';

export function managerPrompt(input: {
  manager: Worker; workspace: WorkspaceProfile; team: Worker[]; busy: Set<string>; history: OfficeMessage[]; message: string; memory: string[];
}): string {
  const { manager, workspace, team, busy, history, message } = input;
  const roster = team.length
    ? team.map((w) => `- id: ${w.id} | ${w.name} | ${ROLE_BY_ID[w.role]?.label ?? w.role} (${dept(w)}) | ${busy.has(w.id) ? 'busy' : 'free'} | ${ROLE_BY_ID[w.role]?.blurb ?? ''}`).join('\n')
    : '(nobody yet — the owner has not hired anyone)';
  const past = history.slice(-12).map((m) => `${m.from === 'owner' ? (workspace.owner || 'Owner') : m.from === 'manager' ? manager.name : 'Specwing'}: ${m.text}`).join('\n');
  return [
    `You are ${manager.name}, the office manager of ${workspace.name || 'this workspace'}${workspace.about ? ` (${workspace.about})` : ''}.`,
    `The owner${workspace.owner ? `, ${workspace.owner},` : ''} talks to you in plain language. You never do the work yourself: you split the request into independent pieces, hand each piece to the best team member, and bring back only decisions that need the owner.`,
    input.memory.length ? `House rules from the owner (always follow them):\n${input.memory.map((m) => `- ${m}`).join('\n')}` : '',
    `Your team:\n${roster}`,
    past ? `Conversation so far:\n${past}` : '',
    `New message from the owner:\n<<<\n${message}\n>>>`,
    [
      'Answer with exactly one JSON object inside a ```json fence and nothing after it:',
      '{"reply": "short reply to the owner, in the owner\'s language", "assignments": [{"workerId": "<id from the team list>", "title": "short title", "brief": "self-contained instructions: goal, inputs, expected output and where to save it"}], "ask": null}',
      'Rules: use only ids from the team list; prefer free members; give each member at most one assignment; keep briefs self-contained (members do not see this conversation).',
      'Chit-chat or questions you can answer from the conversation need no assignments.',
      'If the request is unclear in a way that would waste work, make no assignments and set "ask" to {"question": "…", "choices": ["…", "…"]} with 2–4 short choices, the one you recommend first.',
      'If nobody on the team fits, say which role to hire and make no assignment.',
    ].join('\n'),
  ].filter(Boolean).join('\n\n');
}

/** Read the manager's JSON answer. Tolerates prose around it; returns null when nothing usable is there. */
export function parsePlan(text: string, team: Worker[]): RoutePlan | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  const raw = fenced ?? text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  if (!raw.trim()) return null;
  let j: any;
  try {
    j = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!j || typeof j !== 'object') return null;
  const ids = new Set(team.map((w) => w.id));
  const seen = new Set<string>();
  const assignments = (Array.isArray(j.assignments) ? j.assignments : [])
    .filter((a: any) => a && ids.has(String(a.workerId)) && String(a.brief ?? '').trim())
    .filter((a: any) => (seen.has(a.workerId) ? false : (seen.add(a.workerId), true)))
    .slice(0, 8)
    .map((a: any) => ({ workerId: String(a.workerId), title: String(a.title ?? '').slice(0, 100), brief: String(a.brief).slice(0, 8000) }));
  const ask = j.ask && typeof j.ask === 'object' && String(j.ask.question ?? '').trim()
    ? { question: String(j.ask.question).slice(0, 500), choices: (Array.isArray(j.ask.choices) ? j.ask.choices : []).map(String).filter(Boolean).slice(0, 4) }
    : null;
  return { reply: String(j.reply ?? '').slice(0, 4000) || (assignments.length ? 'On it.' : ''), assignments, ask };
}

/** Routing without a live manager: match the request to roles by keywords and pick free members. */
export function heuristicPlan(message: string, team: Worker[], busy: Set<string>, ownerName: string): RoutePlan {
  const text = message.trim();
  const words = text.split(/\s+/).length;
  if (words <= 3 && !guessRoles(text).length) {
    return { reply: `Hi${ownerName ? ` ${ownerName}` : ''}! Tell me what you need — a design, a video, a fix, a write-up — and I will hand it to the right person.`, assignments: [], ask: null };
  }
  const roles = guessRoles(text);
  const pick = (role: string) => team.find((w) => w.role === role && !busy.has(w.id)) ?? team.find((w) => w.role === role);
  const chosen: Worker[] = [];
  for (const r of roles) {
    const w = pick(r);
    if (w && !chosen.includes(w)) chosen.push(w);
    if (chosen.length >= 3) break;
  }
  if (!chosen.length) {
    const missing = roles[0] ? ROLE_BY_ID[roles[0]]?.label : null;
    if (missing) return { reply: `Nobody on the team does that yet. Hire a ${missing} and I will hand it over.`, assignments: [], ask: null };
    const free = team.filter((w) => !busy.has(w.id));
    if (!free.length) return { reply: 'Everyone is busy right now. I will need you to hire someone or wait a moment.', assignments: [], ask: null };
    return {
      reply: 'Who should take this?',
      assignments: [],
      ask: { question: 'I could not tell who fits best. Who should take it?', choices: free.slice(0, 4).map((w) => `${w.name} (${ROLE_BY_ID[w.role]?.title ?? w.role})`) },
    };
  }
  const title = text.split(/[.!?\n]/)[0]!.slice(0, 80);
  return {
    reply: chosen.length === 1
      ? `Handing this to ${chosen[0]!.name}. I will let you know when it is ready.`
      : `Splitting this between ${chosen.map((w) => w.name).join(', ')}. I will bring back anything that needs you.`,
    assignments: chosen.map((w) => ({
      workerId: w.id, title,
      brief: `${text}\n\nYour part: everything a ${ROLE_BY_ID[w.role]?.label ?? w.role} would do for this request.`,
    })),
    ask: null,
  };
}
