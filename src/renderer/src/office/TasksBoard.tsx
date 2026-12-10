// The task board: every piece of work in the office, by where it stands.
import { useState } from 'react';
import type { AgentJob, Snapshot } from '../../../shared/api';
import { ROLE_BY_ID } from '../../../shared/roles';
import { Icon, ROLE_COLOR, STATUS_TEXT, ago, initials } from '../ui';

type Card = { id: string; title: string; who: { name: string; role: string }[]; at: string; status: string; open: () => void; detail: string | null; kind: 'job' | 'task' };

const COLS: { id: 'working' | 'needs' | 'done' | 'stopped'; label: string; empty: string }[] = [
  { id: 'working', label: 'Working on it', empty: 'Nobody is working right now. Tell your manager what you need.' },
  { id: 'needs', label: 'Waiting on you', empty: 'Nothing is waiting on you.' },
  { id: 'done', label: 'Done', empty: 'Finished work shows up here.' },
  { id: 'stopped', label: 'Stopped', empty: 'Failed or canceled work shows up here.' },
];

export function TasksBoard({ snap, onOpenJob, onOpenTask }: { snap: Snapshot; onOpenJob: (j: AgentJob) => void; onOpenTask: (id: string) => void }) {
  const [who, setWho] = useState<string>('all');
  const reviewed = new Set(snap.office.reviewed);
  const byCol: Record<string, Card[]> = { working: [], needs: [], done: [], stopped: [] };
  const roleOf = (id: string) => snap.workers.find((w) => w.id === id)?.role ?? '';
  for (const j of snap.jobs) {
    if (who !== 'all' && j.workerId !== who) continue;
    const col = j.status === 'running' ? 'working' : j.status === 'done' ? (reviewed.has(j.id) ? 'done' : 'needs') : 'stopped';
    byCol[col]!.push({
      id: j.id, kind: 'job', title: j.title, who: [{ name: j.workerName, role: roleOf(j.workerId) }], at: j.endedAt ?? j.createdAt,
      status: j.status === 'running' ? 'Working' : j.status === 'done' ? (reviewed.has(j.id) ? 'Done' : 'Ready to review') : j.status === 'failed' ? 'Failed' : 'Canceled',
      detail: j.status === 'running' ? null : j.summary, open: () => onOpenJob(j),
    });
  }
  for (const t of snap.tasks) {
    const team = snap.activity.filter((a) => a.refId === t.id).map((a) => snap.workers.find((w) => w.id === a.workerId)).filter(Boolean);
    if (who !== 'all' && !team.some((w) => w!.id === who)) continue;
    const col = ['awaiting_decision', 'blocked', 'interrupted', 'paused'].includes(t.status) ? 'needs' : t.status === 'delivered' ? 'done' : ['failed', 'canceled'].includes(t.status) ? 'stopped' : 'working';
    byCol[col]!.push({
      id: t.id, kind: 'task', title: t.title, who: team.map((w) => ({ name: w!.name, role: w!.role })), at: t.updatedAt, status: STATUS_TEXT[t.status] ?? t.status,
      detail: t.nextAction, open: () => onOpenTask(t.id),
    });
  }
  const members = snap.workers.filter((w) => !w.archived && w.role !== 'manager');
  return (
    <div className="board">
      <header className="board-head">
        <h1>Tasks</h1>
        <div className="board-filter">
          <button className={who === 'all' ? 'on' : ''} onClick={() => setWho('all')}>Everyone</button>
          {members.map((w) => (
            <button key={w.id} className={who === w.id ? 'on' : ''} onClick={() => setWho(w.id)} style={{ ['--role' as any]: ROLE_COLOR[w.role] }}>
              <span className="av-dot">{initials(w.name)}</span> {w.name}
            </button>
          ))}
        </div>
      </header>
      <div className="board-cols">
        {COLS.map((c) => (
          <section key={c.id} className={`col col-${c.id}`}>
            <h2>{c.label} <span>{byCol[c.id]!.length}</span></h2>
            <div className="col-list">
              {!byCol[c.id]!.length && <p className="col-empty">{c.empty}</p>}
              {byCol[c.id]!.sort((a, b) => b.at.localeCompare(a.at)).map((card) => (
                <button key={card.id} className="tcard" onClick={card.open}>
                  <div className="tcard-top">
                    <span className="tcard-status">{card.kind === 'task' && <Icon name="branch" size={11} />} {card.status}</span>
                    <time>{ago(card.at)}</time>
                  </div>
                  <strong>{card.title}</strong>
                  {card.detail && <p className="ellipsis-2">{card.detail}</p>}
                  <div className="tcard-who">
                    {card.who.map((w, i) => (
                      <span key={i} className="tc-who" style={{ ['--role' as any]: ROLE_COLOR[w.role] }}>
                        <span className="av-dot">{initials(w.name)}</span> {w.name} <em>{ROLE_BY_ID[w.role as keyof typeof ROLE_BY_ID]?.title}</em>
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
