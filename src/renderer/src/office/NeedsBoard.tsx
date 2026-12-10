// The Needs you board: everything waiting on the owner, in one place. Minimizes to a slim strip that keeps the count.
import { useState } from 'react';
import type { AgentJob, Decision, OfficeMessage, Snapshot } from '../../../shared/api';
import { api, Icon, ago, cleanError } from '../ui';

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

export function NeedsBoard(props: {
  snap: Snapshot; collapsed: boolean; onToggle: () => void; onOpenTask: (id: string) => void; onOpenJob: (j: AgentJob) => void;
  onChange: () => Promise<void> | void; onError: (m: string) => void; managerName: string;
}) {
  const { snap } = props;
  const items = needsItems(snap);
  const [busy, setBusy] = useState<string | null>(null);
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

  if (props.collapsed) {
    return (
      <aside className="needs collapsed" aria-label="Needs you">
        <button className="needs-strip" onClick={props.onToggle} title="Show the Needs you board">
          <span className={`needs-count ${urgent ? 'hot' : ''}`}>{items.length}</span>
          <span className="needs-vert">Needs you</span>
        </button>
      </aside>
    );
  }

  return (
    <aside className="needs" aria-label="Needs you">
      <header className="needs-head">
        <div>
          <h2>Needs you</h2>
          <p>{items.length ? `${items.length} item${items.length === 1 ? '' : 's'} waiting on you` : 'Nothing is waiting on you.'}</p>
        </div>
        <button className="icon-btn" title="Minimize" onClick={props.onToggle}><Icon name="chevron" size={15} /></button>
      </header>
      <div className="needs-list">
        {!items.length && (
          <div className="needs-empty">
            <svg width="54" height="40" viewBox="0 0 54 40" aria-hidden="true"><rect x="9" y="4" width="36" height="34" rx="4" fill="none" stroke="currentColor" strokeWidth="2" /><rect x="19" y="1" width="16" height="7" rx="2" fill="currentColor" /><path d="M18 22l6 6 12-12" fill="none" stroke="var(--green)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <span>Questions, approvals and finished work land here. {props.managerName} only brings you what needs a decision.</span>
          </div>
        )}
        {items.map((it) => {
          if (it.kind === 'ask') {
            return (
              <article key={it.id} className="need need-ask">
                <div className="need-meta"><Icon name="question" size={13} /> {props.managerName} asks · {ago(it.at)}</div>
                <p className="need-q">{it.msg.ask!.question}</p>
                <div className="need-choices">
                  {it.msg.ask!.choices.map((c) => (
                    <button key={c} className="btn btn-sm" disabled={busy === it.id} onClick={() => act(it.id, () => api.officeAnswer({ messageId: it.msg.id, answer: c }))}>{c}</button>
                  ))}
                </div>
              </article>
            );
          }
          if (it.kind === 'decision') {
            const d = it.decision;
            return (
              <article key={it.id} className="need need-ask">
                <div className="need-meta"><Icon name="question" size={13} /> Decision · {it.taskTitle}</div>
                <p className="need-q">{d.question}</p>
                <div className="need-choices">
                  {d.choices.map((c) => (
                    <button key={c} className="btn btn-sm" disabled={busy === it.id} onClick={() => act(it.id, () => api.answerDecision({ decisionId: d.id, answer: c, saveAsRule: false }))}>{c}</button>
                  ))}
                  <button className="btn btn-sm btn-ghost" onClick={() => props.onOpenTask(d.taskId)}>Open task</button>
                </div>
              </article>
            );
          }
          if (it.kind === 'task') {
            return (
              <article key={it.id} className="need need-bad">
                <div className="need-meta"><Icon name="warn" size={13} /> {it.status === 'blocked' ? 'Blocked' : 'Interrupted'} · {ago(it.at)}</div>
                <p className="need-q">{it.title}</p>
                <div className="need-choices"><button className="btn btn-sm" onClick={() => props.onOpenTask(it.taskId)}>See what happened</button></div>
              </article>
            );
          }
          const j = it.job;
          if (it.kind === 'failed') {
            return (
              <article key={it.id} className="need need-bad">
                <div className="need-meta"><Icon name="x" size={13} /> {j.workerName} could not finish · {ago(it.at)}</div>
                <p className="need-q">{j.title}</p>
                {j.summary && <p className="need-sum">{j.summary.slice(0, 180)}</p>}
                <div className="need-choices">
                  <button className="btn btn-sm" disabled={busy === it.id} onClick={() => act(it.id, async () => { await api.startJob({ workerId: j.workerId, projectId: j.projectId, prompt: j.prompt, title: j.title, skills: j.skills, mcp: j.mcp, mode: j.mode }); await api.markReviewed([j.id]); })}>Try again</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => props.onOpenJob(j)}>Details</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => seen([j.id])}>Dismiss</button>
                </div>
              </article>
            );
          }
          return (
            <article key={it.id} className="need need-review">
              <div className="need-meta"><Icon name="check" size={13} /> {j.workerName} finished · {ago(it.at)}{j.simulated ? ' · simulated' : ''}</div>
              <p className="need-q">{j.title}</p>
              {j.summary && <p className="need-sum">{j.summary.slice(0, 220)}</p>}
              <div className="need-choices">
                <button className="btn btn-sm btn-primary" onClick={() => props.onOpenJob(j)}>Review{j.filesChanged ? ` ${j.filesChanged} file${j.filesChanged === 1 ? '' : 's'}` : ''}</button>
                <button className="btn btn-sm btn-ghost" onClick={() => seen([j.id])}>Looks good</button>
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
    </aside>
  );
}
