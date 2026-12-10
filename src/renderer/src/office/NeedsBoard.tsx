// The Needs you board: everything waiting on the owner, in one place. Minimizes to a slim strip that keeps the count.
import { useState, type ReactNode } from 'react';
import type { AgentJob, Decision, OfficeMessage, Snapshot } from '../../../shared/api';
import { DEPARTMENTS, ROLE_BY_ID } from '../../../shared/roles';
import { api, Icon, ROLE_COLOR, ago, cleanError } from '../ui';

export type NeedItem =
  | { kind: 'ask'; id: string; at: string; msg: OfficeMessage }
  | { kind: 'decision'; id: string; at: string; decision: Decision; taskTitle: string }
  | { kind: 'task'; id: string; at: string; taskId: string; title: string; status: string }
  | { kind: 'review'; id: string; at: string; job: AgentJob }
  | { kind: 'failed'; id: string; at: string; job: AgentJob };

export function needsItems(snap: Snapshot): NeedItem[] {
  const out: NeedItem[] = [];
  const reviewed = new Set(snap.office.reviewed);
  for (const m of snap.office.thread) if (m.ask && !m.ask.answer && !m.pending) out.push({ kind: 'ask', id: m.id, at: m.at, msg: m });
  for (const d of snap.decisions) {
    const t = snap.tasks.find((x) => x.id === d.taskId);
    out.push({ kind: 'decision', id: d.id, at: d.createdAt, decision: d, taskTitle: t?.title ?? 'Task' });
  }
  for (const t of snap.tasks) {
    if ((t.status === 'blocked' || t.status === 'interrupted') && !snap.decisions.some((d) => d.taskId === t.id)) out.push({ kind: 'task', id: t.id, at: t.updatedAt, taskId: t.id, title: t.title, status: t.status });
  }
  for (const j of snap.jobs) {
    if (reviewed.has(j.id)) continue;
    if (j.status === 'done') out.push({ kind: 'review', id: j.id, at: j.endedAt ?? j.createdAt, job: j });
    else if (j.status === 'failed') out.push({ kind: 'failed', id: j.id, at: j.endedAt ?? j.createdAt, job: j });
  }
  const order = { ask: 0, decision: 0, task: 1, failed: 2, review: 3 } as const;
  return out.sort((a, b) => order[a.kind] - order[b.kind] || b.at.localeCompare(a.at));
}

type Who = { name: string; role: string; dept: string };

export function NeedsBoard(props: {
  snap: Snapshot; collapsed: boolean; onToggle: () => void; onOpenTask: (id: string) => void; onOpenJob: (j: AgentJob) => void;
  onChange: () => Promise<void> | void; onError: (m: string) => void; managerName: string;
}) {
  const { snap } = props;
  const items = needsItems(snap);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [shut, setShut] = useState<Set<string>>(new Set());
  const [pick, setPick] = useState<Record<string, string>>({});
  const [own, setOwn] = useState<Record<string, string>>({});
  const act = async (id: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await fn();
      await props.onChange();
    } catch (e) {
      props.onError(cleanError(e));
    } finally {
      setBusy(null);
    }
  };
  const seen = (ids: string[]) => act(ids[0] ?? 'all', () => api.markReviewed(ids));
  const urgent = items.filter((i) => i.kind !== 'review').length;

  // Who each item comes from, so it carries their chip and lands under their department.
  const manager = snap.workers.find((w) => w.id === snap.office.managerId);
  const whoOf = (it: NeedItem): Who => {
    const byId = (id: string | undefined) => snap.workers.find((w) => w.id === id);
    let w = manager;
    if (it.kind === 'review' || it.kind === 'failed') w = byId(it.job.workerId) ?? w;
    else if (it.kind === 'decision') w = byId(snap.activity.find((a) => a.refId === it.decision.taskId)?.workerId) ?? w;
    else if (it.kind === 'task') w = byId(snap.activity.find((a) => a.refId === it.taskId)?.workerId) ?? w;
    const role = w?.role ?? 'manager';
    return { name: w?.name ?? props.managerName, role, dept: ROLE_BY_ID[role]?.department ?? 'office' };
  };
  const rows = items.map((it) => ({ it, who: whoOf(it) }));
  const depts = DEPARTMENTS.filter((d) => rows.some((r) => r.who.dept === d.id)).map((d) => ({ ...d, n: rows.filter((r) => r.who.dept === d.id).length }));
  const shown = rows.filter((r) => !filter || r.who.dept === filter);
  // The first card starts open; the owner can open or close any of them.
  const isOpen = (id: string, i: number) => open.has(id) || (i === 0 && !shut.has(id));
  const toggle = (id: string, i: number) => {
    if (isOpen(id, i)) { setShut(new Set(shut).add(id)); const o = new Set(open); o.delete(id); setOpen(o); }
    else { setOpen(new Set(open).add(id)); const c = new Set(shut); c.delete(id); setShut(c); }
  };

  if (props.collapsed) return null;

  const chip = (w: Who) => (
    <span className="who-chip" style={{ ['--role' as string]: ROLE_COLOR[w.role] ?? 'var(--cobalt)' }}>
      <span className="av-dot">{w.name.slice(0, 1)}</span>{w.name}
    </span>
  );

  /** A question card: numbered choices, the manager's pick marked, or the owner's own words. */
  const question = (id: string, choices: string[], recommend: boolean, to: string, send: (answer: string) => Promise<unknown>) => {
    const answer = (own[id] ?? '').trim() || pick[id] || '';
    return (
      <>
        <div className="opts" role="radiogroup">
          {choices.map((c, n) => (
            <button key={c} role="radio" aria-checked={pick[id] === c} className={`opt-row ${pick[id] === c && !(own[id] ?? '').trim() ? 'on' : ''}`} onClick={() => { setPick({ ...pick, [id]: c }); setOwn({ ...own, [id]: '' }); }}>
              <span className="radio" /><span className="n">{n + 1}</span><span className="t">{c}</span>
              {recommend && n === 0 && <span className="rec">Recommended</span>}
            </button>
          ))}
        </div>
        <input className="own-answer" placeholder="Or write your own answer, or ask a question" value={own[id] ?? ''} maxLength={600}
          onChange={(e) => setOwn({ ...own, [id]: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && answer) void act(id, () => send(answer)); }} />
        <div className="need-send">
          <button className="btn btn-sm btn-primary" disabled={!answer || busy === id} onClick={() => void act(id, () => send(answer))}>Send to {to}</button>
        </div>
      </>
    );
  };

  return (
    <aside className="needs" aria-label="Needs you">
      <header className="needs-head">
        <h2>Needs you {items.length > 0 && <span className="needs-n">{items.length}</span>}</h2>
        <button className="icon-btn" title="Hide the board" onClick={props.onToggle}><Icon name="x" size={15} /></button>
      </header>
      {depts.length > 0 && (
        <div className="needs-filter">
          {depts.map((d) => (
            <button key={d.id} className={filter === d.id ? 'on' : ''} style={{ ['--dept' as string]: d.color }} onClick={() => setFilter(filter === d.id ? null : d.id)}>
              <i />{d.label} <b>{d.n}</b>
            </button>
          ))}
        </div>
      )}
      <div className="needs-list">
        {!items.length && (
          <div className="needs-empty">
            <svg width="54" height="40" viewBox="0 0 54 40" aria-hidden="true"><rect x="9" y="4" width="36" height="34" rx="4" fill="none" stroke="currentColor" strokeWidth="2" /><rect x="19" y="1" width="16" height="7" rx="2" fill="currentColor" /><path d="M18 22l6 6 12-12" fill="none" stroke="var(--green)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <strong style={{ color: 'var(--text)' }}>All clear.</strong>
            <span>Free for the next thing. Questions, approvals and finished work land here; {props.managerName} only brings you what needs a decision.</span>
          </div>
        )}
        {shown.map(({ it, who }, i) => {
          const on = isOpen(it.id, i);
          const head = (title: string, extra?: ReactNode) => (
            <>
              <button className="need-head" onClick={() => toggle(it.id, i)} aria-expanded={on}>
                <strong>{title}</strong><Icon name="chevron-down" size={15} />
              </button>
              <div className="need-by">{chip(who)}{extra}<span>{ago(it.at)}</span></div>
            </>
          );
          if (it.kind === 'ask') {
            const m = it.msg;
            const idx = snap.office.thread.findIndex((x) => x.id === m.id);
            const asked = snap.office.thread.slice(0, idx).reverse().find((x) => x.from === 'owner');
            const title = asked ? asked.text.split('\n')[0]!.slice(0, 70) : 'A question for you';
            return (
              <article key={it.id} className={`need need-ask ${on ? 'open' : ''}`}>
                {head(title)}
                <div className="need-body opts">
                  <p className="need-q">{m.ask!.question}</p>
                  {question(it.id, m.ask!.choices, !m.simulated, who.name, (answer) => api.officeAnswer({ messageId: m.id, answer }))}
                </div>
              </article>
            );
          }
          if (it.kind === 'decision') {
            const d = it.decision;
            return (
              <article key={it.id} className={`need need-ask ${on ? 'open' : ''}`}>
                {head(it.taskTitle)}
                <div className="need-body opts">
                  <p className="need-q">{d.question}</p>
                  {question(it.id, d.choices, false, who.name, (answer) => api.answerDecision({ decisionId: d.id, answer, saveAsRule: false }))}
                  <button className="link-btn" style={{ alignSelf: 'flex-start' }} onClick={() => props.onOpenTask(d.taskId)}>Open the task</button>
                </div>
              </article>
            );
          }
          if (it.kind === 'task') {
            return (
              <article key={it.id} className={`need need-bad ${on ? 'open' : ''}`}>
                {head(it.title, <span className="kind-chip kind-bad">{it.status === 'blocked' ? 'Blocked' : 'Interrupted'}</span>)}
                <div className="need-body need-send" style={{ justifyContent: 'flex-start' }}>
                  <button className="btn btn-sm" onClick={() => props.onOpenTask(it.taskId)}>See what happened</button>
                </div>
              </article>
            );
          }
          const j = it.job;
          if (it.kind === 'failed') {
            return (
              <article key={it.id} className={`need need-bad ${on ? 'open' : ''}`}>
                {head(j.title, <span className="kind-chip kind-bad">Could not finish</span>)}
                <div className="need-body opts">
                  {j.summary && <p className="need-sum">{j.summary.slice(0, 180)}</p>}
                  <div className="need-send">
                    <button className="btn btn-sm btn-ghost" onClick={() => seen([j.id])}>Dismiss</button>
                    <button className="btn btn-sm" onClick={() => props.onOpenJob(j)}>Details</button>
                    <button className="btn btn-sm btn-primary" disabled={busy === it.id} onClick={() => act(it.id, async () => { await api.startJob({ workerId: j.workerId, projectId: j.projectId, prompt: j.prompt, title: j.title, skills: j.skills, mcp: j.mcp, mode: j.mode }); await api.markReviewed([j.id]); })}>Try again</button>
                  </div>
                </div>
              </article>
            );
          }
          return (
            <article key={it.id} className={`need need-review ${on ? 'open' : ''}`}>
              {head(j.title, <span className="kind-chip kind-done">Finished{j.simulated ? ' · demo' : ''}</span>)}
              <div className="need-body opts">
                {j.summary && <p className="need-sum">{j.summary.slice(0, 220)}</p>}
                <div className="need-send">
                  <button className="btn btn-sm btn-ghost" onClick={() => seen([j.id])}>Looks good</button>
                  <button className="btn btn-sm btn-primary" onClick={() => props.onOpenJob(j)}>Review{j.filesChanged ? ` ${j.filesChanged} file${j.filesChanged === 1 ? '' : 's'}` : ''}</button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {items.some((i) => i.kind === 'review') && (
        <footer className="needs-foot">
          <button className="btn btn-sm btn-ghost" onClick={() => seen(items.filter((i) => i.kind === 'review').map((i) => i.id))}>Mark all finished work as seen</button>
        </footer>
      )}
      {urgent > 0 && <span className="sr-only" role="status">{urgent} questions wait on you</span>}
    </aside>
  );
}
