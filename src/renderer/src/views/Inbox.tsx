import { useState } from 'react';
import type { AgentJob, Snapshot } from '../../../shared/api';
import type { QuickAction } from '../../../shared/catalog';
import { Icon, StatusPill, Button, TARGET_TEXT, elapsed, ago, ROLE_COLOR, initials } from '../ui';
import { QuickActionGrid } from './QuickActions';

type Row = Snapshot['tasks'][number];

const NEEDS = ['awaiting_decision', 'blocked', 'interrupted', 'paused', 'failed'];
const WORKING = ['queued', 'reading', 'defining', 'planning', 'implementing', 'verifying', 'repairing', 'reviewing', 'delivering'];

export function Inbox(props: {
  snap: Snapshot; projectId: string | null; onOpen: (id: string) => void; onAssign: () => void; installed: Set<string>;
  onQuick: (a: QuickAction) => void; onAllQuick: () => void; onOpenJob: (j: AgentJob) => void; onStudio: () => void;
}) {
  const { snap } = props;
  const [filter, setFilter] = useState<string>('all');
  const [q, setQ] = useState('');
  const match = (t: { projectId: string; title: string }) => (filter === 'all' || t.projectId === filter) && t.title.toLowerCase().includes(q.toLowerCase());
  const tasks = snap.tasks.filter(match);
  const jobs = snap.jobs.filter(match);
  const needs = tasks.filter((t) => NEEDS.includes(t.status));
  const working = tasks.filter((t) => WORKING.includes(t.status));
  const done = tasks.filter((t) => t.status === 'delivered');
  const project = (id: string) => snap.projects.find((p) => p.id === id)?.name ?? '';
  const busy = new Set(snap.activity.map((a) => a.workerId));
  return (
    <div className="inbox">
      <header className="page-head">
        <div>
          <h1>Inbox</h1>
          <p className="muted">Decisions that need you, work in progress and completed deliveries.</p>
        </div>
        <div className="head-actions">
          <Button icon="studio" onClick={props.onStudio}>Studio</Button>
          <Button kind="primary" icon="plus" onClick={props.onAssign}>Assign task</Button>
        </div>
      </header>

      <div className="stats">
        <div className="stat amber"><span>Needs you</span><strong>{needs.length}</strong></div>
        <div className="stat cobalt"><span>In progress</span><strong>{working.length + jobs.filter((j) => j.status === 'running').length}</strong></div>
        <div className="stat green"><span>Delivered</span><strong>{done.length + jobs.filter((j) => j.status === 'done').length}</strong></div>
        <button className="stat agents" onClick={props.onStudio}>
          <span>Agents</span>
          <span className="stat-agents">
            {snap.workers.filter((w) => !w.archived).map((w) => (
              <i key={w.id} className={busy.has(w.id) ? 'busy' : ''} style={{ ['--role' as any]: ROLE_COLOR[w.role] }} title={w.name}>{initials(w.name)}</i>
            ))}
          </span>
          <em>{busy.size} working</em>
        </button>
      </div>

      <section className="inbox-section">
        <h2 className="tone-cobalt"><Icon name="bolt" size={14} /> Quick actions <button className="link small" onClick={props.onAllQuick}>All {'→'}</button></h2>
        <QuickActionGrid installed={props.installed} onPick={props.onQuick} limit={8} />
      </section>

      <div className="inbox-filter">
        <div className="palette-input boxed"><Icon name="search" size={14} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by title" /></div>
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All repositories</option>
          {snap.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>

      <Section title="Needs you" icon="question" tone="amber" rows={needs} empty="Nothing needs you right now." onOpen={props.onOpen} project={project} />
      <Section title="In progress" icon="clock" tone="cobalt" rows={working} empty="No tasks are running." onOpen={props.onOpen} project={project} />

      <section className="inbox-section">
        <h2 className="tone-violet"><Icon name="send" size={14} /> Agent jobs <span className="count">{jobs.length}</span></h2>
        {jobs.length === 0 ? (
          <div className="empty">Direct jobs you give to agents from the Studio or a quick action appear here.</div>
        ) : (
          <ul className="rows" role="list">
            {jobs.slice(0, 12).map((j) => (
              <li key={j.id}>
                <button className="row job-row" onClick={() => props.onOpenJob(j)}>
                  <span className="row-title ellipsis">{j.title}</span>
                  <span className={`pill ${j.status === 'running' ? 'pill-work' : j.status === 'done' ? 'pill-done' : j.status === 'failed' ? 'pill-bad' : 'pill-idle'}`}>
                    <Icon name={j.status === 'done' ? 'check' : j.status === 'failed' ? 'x' : j.status === 'running' ? 'dot' : 'stop'} size={12} className={j.status === 'running' ? 'spin-soft' : undefined} />
                    {j.status === 'running' ? 'Running' : j.status === 'done' ? 'Done' : j.status === 'failed' ? 'Failed' : 'Canceled'}
                  </span>
                  <span className="row-meta"><span className="ac-avatar xs" style={{ ['--role' as any]: ROLE_COLOR[snap.workers.find((w) => w.id === j.workerId)?.role ?? 'developer'] }}>{initials(j.workerName)}</span> {j.workerName}{j.simulated ? <em className="sim"> · simulated</em> : null}</span>
                  <span className="row-meta ellipsis mono">{j.mode === 'readonly' ? 'read-only' : j.branch ?? '—'}{j.filesChanged ? ` · ${j.filesChanged} file(s)` : ''}</span>
                  <span className="row-meta mono">{ago(j.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Section title="Delivered" icon="check" tone="green" rows={done} empty="Completed deliveries appear here." onOpen={props.onOpen} project={project} />
    </div>
  );
}

function Section(props: { title: string; icon: string; tone: string; rows: Row[]; empty: string; onOpen: (id: string) => void; project: (id: string) => string }) {
  return (
    <section className="inbox-section">
      <h2 className={`tone-${props.tone}`}>
        <Icon name={props.icon} size={14} /> {props.title} <span className="count">{props.rows.length}</span>
      </h2>
      {props.rows.length === 0 ? (
        <div className="empty">{props.empty}</div>
      ) : (
        <ul className="rows" role="list">
          {props.rows.map((t) => (
            <li key={t.id}>
              <button className="row" onClick={() => props.onOpen(t.id)}>
                <span className="row-title ellipsis">{t.title}</span>
                <StatusPill status={t.status} />
                <span className="row-meta">
                  {t.summary.n ? (
                    <span className="crit-bar" title={`${t.summary.checked} of ${t.summary.n} criteria checked`}>
                      <span className="crit-track"><span style={{ width: `${(t.summary.checked / t.summary.n) * 100}%` }} /></span>
                      {t.summary.checked}/{t.summary.n} criteria
                    </span>
                  ) : 'Acceptance not defined yet'}
                </span>
                <span className="row-meta ellipsis">{t.nextAction ?? `${TARGET_TEXT[t.target]} · ${props.project(t.projectId)}`}</span>
                <span className="row-meta mono">{elapsed(Date.parse(t.updatedAt) - Date.parse(t.createdAt))}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
