// Pulse: what the office produced and what each member cost.
import { useEffect, useState } from 'react';
import type { Dashboard, Snapshot } from '../../../shared/api';
import { ROLE_BY_ID } from '../../../shared/roles';
import { api, Icon, ROLE_COLOR, ago, elapsed, initials } from '../ui';
import { fmt } from '../views/Dashboard';

const money = (n: number) => (n >= 100 ? `$${n.toFixed(0)}` : n >= 1 ? `$${n.toFixed(2)}` : n > 0 ? `$${n.toFixed(3)}` : '$0');

export function Pulse({ snap, onOpenJob, onOpenTask }: { snap: Snapshot; onOpenJob: (id: string) => void; onOpenTask: (id: string) => void }) {
  const [d, setD] = useState<Dashboard | null>(null);
  useEffect(() => void api.dashboard().then(setD).catch(() => undefined), [snap.cursor, snap.jobs.length, snap.jobs.filter((j) => j.status === 'running').length]);
  if (!d) return <div className="pulse"><div className="loading">Loading…</div></div>;

  const members = snap.workers.filter((w) => !w.archived);
  const rows = members.map((w) => {
    const jobs = snap.jobs.filter((j) => j.workerId === w.id);
    const u = d.byAgent.find((a) => a.workerId === w.id);
    return {
      w, done: jobs.filter((j) => j.status === 'done').length, failed: jobs.filter((j) => j.status === 'failed').length,
      files: jobs.reduce((a, j) => a + j.filesChanged, 0), cost: u?.cost ?? 0, tokens: (u?.input ?? 0) + (u?.output ?? 0), ms: u?.ms ?? 0, runs: u?.runs ?? 0,
    };
  }).sort((a, b) => b.done + b.runs - (a.done + a.runs));
  const maxDone = Math.max(1, ...rows.map((r) => r.done + r.failed));
  const maxCost = Math.max(0.0001, ...rows.map((r) => r.cost));
  const doneJobs = snap.jobs.filter((j) => j.status === 'done').length;

  return (
    <div className="pulse">
      <header className="pulse-head">
        <h1>Pulse</h1>
        <p className="pulse-sum">
          The studio finished <strong>{doneJobs + d.tasks.delivered}</strong> piece{doneJobs + d.tasks.delivered === 1 ? '' : 's'} of work,
          changed <strong>{d.jobs.filesChanged}</strong> file{d.jobs.filesChanged === 1 ? '' : 's'} and used <strong>{fmt(d.totals.input + d.totals.output)}</strong> tokens
          {d.totals.cost > 0 ? <> for <strong>{money(d.totals.cost)}</strong></> : null}.
          {d.totals.simulated > 0 && <span className="muted"> {d.totals.simulated} run{d.totals.simulated === 1 ? ' was' : 's were'} simulated by the demo connection.</span>}
        </p>
      </header>
      <section className="pulse-table" aria-label="Output and cost per member">
        <div className="pt-row pt-head"><span>Member</span><span>Output</span><span>Cost</span><span>Time working</span></div>
        {rows.map((r) => (
          <div key={r.w.id} className="pt-row" style={{ ['--role' as any]: ROLE_COLOR[r.w.role] }}>
            <span className="pt-who">
              <span className="av-dot">{initials(r.w.name)}</span>
              <span><strong>{r.w.name}</strong><em>{snap.profiles[r.w.id]?.title || ROLE_BY_ID[r.w.role]?.title}</em></span>
            </span>
            <span className="pt-bar">
              <span className="meter"><i style={{ width: `${(r.done / maxDone) * 100}%` }} /><i className="bad" style={{ width: `${(r.failed / maxDone) * 100}%` }} /></span>
              <span className="pt-num">{r.done} done{r.failed ? `, ${r.failed} failed` : ''}{r.files ? ` · ${r.files} files` : ''}</span>
            </span>
            <span className="pt-bar">
              <span className="meter cost"><i style={{ width: `${(r.cost / maxCost) * 100}%` }} /></span>
              <span className="pt-num">{r.cost ? money(r.cost) : r.tokens ? `${fmt(r.tokens)} tok` : '—'}</span>
            </span>
            <span className="pt-num">{r.ms ? elapsed(r.ms) : '—'}</span>
          </div>
        ))}
      </section>
      <section className="pulse-feed">
        <h2>Recently</h2>
        {!d.feed.length && <p className="muted">Nothing has happened yet.</p>}
        {d.feed.slice(0, 30).map((f, i) => (
          <button key={i} className="feed-row" onClick={() => (f.job ? onOpenJob(f.ref) : onOpenTask(f.ref))}>
            <Icon name={f.job ? 'bolt' : 'branch'} size={13} />
            <span className="ellipsis">{f.text}</span>
            {f.title && <em className="ellipsis">{f.title}</em>}
            <time>{ago(f.at)}</time>
          </button>
        ))}
      </section>
    </div>
  );
}
