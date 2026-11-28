import { useState } from 'react';
import type { AgentJob, Snapshot } from '../../../shared/api';
import { api, Button, Icon, StatusPill, TARGET_TEXT, ago, cleanError, elapsed } from '../ui';

/** Overview of one repository: its tasks, agent jobs and Specwing worktrees, plus terminal and removal. */
export function RepoView(props: {
  snap: Snapshot; projectId: string; onOpenTask: (id: string) => void; onOpenJob: (j: AgentJob) => void; onAssign: () => void; onQuick: () => void;
  onTerminal: () => void; onRemove: () => void; onError: (m: string) => void; onChange: () => Promise<void>;
}) {
  const { snap } = props;
  const p = snap.projects.find((x) => x.id === props.projectId);
  const [busy, setBusy] = useState<string | null>(null);
  if (!p) return <div className="repo-view"><div className="empty">This repository is no longer connected.</div></div>;
  const tasks = snap.tasks.filter((t) => t.projectId === p.id);
  const jobs = snap.jobs.filter((j) => j.projectId === p.id);
  const finished = jobs.filter((j) => j.status !== 'running');
  const act = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    try {
      await fn();
      await props.onChange();
    } catch (e) {
      props.onError(cleanError(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="repo-view">
      <header className="page-head">
        <div className="repo-title">
          <span className="repo-icon"><Icon name="repo" size={20} /></span>
          <div>
            <h1>{p.name}</h1>
            <p className="muted mono small">{p.root}</p>
            <p className="muted small">base <span className="mono">{p.baseBranch}</span>{p.remoteUrl ? <> · <span className="mono">{p.remoteUrl.replace(/^https:\/\/github.com\//, '')}</span></> : ' · no GitHub remote'}{p.isSample ? ' · bundled sample' : ''}</p>
          </div>
        </div>
        <div className="head-actions">
          <Button icon="terminal" onClick={props.onTerminal}>Terminal</Button>
          <Button icon="folder" onClick={() => void api.openFolder({ kind: 'project', id: p.id })}>Open folder</Button>
          <Button icon="bolt" onClick={props.onQuick}>Quick action</Button>
          <Button kind="primary" icon="plus" onClick={props.onAssign}>Assign task</Button>
        </div>
      </header>

      <div className="kpis small4">
        <div className="kpi"><span>Tasks</span><strong>{tasks.length}</strong><em>{tasks.filter((t) => t.status === 'delivered').length} delivered</em></div>
        <div className="kpi"><span>Agent jobs</span><strong>{jobs.length}</strong><em>{jobs.filter((j) => j.status === 'running').length} running</em></div>
        <div className="kpi"><span>Worktrees</span><strong>{tasks.filter((t) => t.worktree).length + jobs.filter((j) => j.mode === 'worktree' && j.cwd).length}</strong><em>made by Specwing</em></div>
        <div className="kpi"><span>Files changed by jobs</span><strong>{jobs.reduce((n, j) => n + j.filesChanged, 0)}</strong><em>across {jobs.filter((j) => j.headSha).length} commits</em></div>
      </div>

      <section className="inbox-section">
        <h2><Icon name="branch" size={14} /> Tasks <span className="count">{tasks.length}</span></h2>
        {tasks.length === 0 ? <div className="empty">No tasks yet. Assign one to run the full pipeline: acceptance, checks, repair, review and delivery.</div> : (
          <ul className="rows">
            {tasks.map((t) => (
              <li key={t.id}>
                <button className="row" onClick={() => props.onOpenTask(t.id)}>
                  <span className="row-title ellipsis">{t.title}</span>
                  <StatusPill status={t.status} />
                  <span className="row-meta">{t.summary.n ? `${t.summary.checked}/${t.summary.n} criteria` : '—'}</span>
                  <span className="row-meta ellipsis mono">{t.branch ?? TARGET_TEXT[t.target]}</span>
                  <span className="row-meta mono">{elapsed(Date.parse(t.updatedAt) - Date.parse(t.createdAt))}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="inbox-section">
        <h2 className="tone-violet"><Icon name="send" size={14} /> Agent jobs <span className="count">{jobs.length}</span>
          {finished.length > 0 && <button className="link small" disabled={busy !== null} onClick={() => confirm(`Discard ${finished.length} finished job(s)? Their worktrees and specwing/job-* branches are deleted. Your own branches and files are not touched.`) && void act('all', async () => { for (const j of finished) await api.discardJob(j.id, true); })}>Clean up finished</button>}
        </h2>
        {jobs.length === 0 ? <div className="empty">No direct jobs yet.</div> : (
          <table className="grid">
            <thead><tr><th>Job</th><th>Agent</th><th>Status</th><th>Branch</th><th>Tokens</th><th /></tr></thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id}>
                  <td><button className="link" onClick={() => props.onOpenJob(j)}>{j.title}</button><div className="muted small">{ago(j.createdAt)}{j.simulated ? ' · simulated' : ''}</div></td>
                  <td>{j.workerName}</td>
                  <td><span className={`pill ${j.status === 'running' ? 'pill-work' : j.status === 'done' ? 'pill-done' : j.status === 'failed' ? 'pill-bad' : 'pill-idle'}`}>{j.status}</span></td>
                  <td className="mono small">{j.mode === 'readonly' ? 'read-only' : j.branch ?? '—'}{j.filesChanged ? ` · ${j.filesChanged} files` : ''}</td>
                  <td className="mono small">{j.usage ? `${((j.usage.inputTokens ?? 0) + (j.usage.outputTokens ?? 0)).toLocaleString()}` : '—'}</td>
                  <td className="row-actions">
                    {j.headSha && <button className="link" onClick={() => void act(`p-${j.id}`, () => api.exportJobPatch(j.id))}>Export patch</button>}
                    {j.mode === 'worktree' && j.cwd && <button className="link" onClick={() => void api.openFolder({ kind: 'job', id: j.id })}>Folder</button>}
                    {j.status !== 'running' && <button className="link danger" disabled={busy !== null} onClick={() => confirm(`Discard "${j.title}"? Its worktree and branch ${j.branch ?? ''} are deleted.`) && void act(`d-${j.id}`, () => api.discardJob(j.id, true))}>Discard</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="danger-zone">
        <div>
          <strong>Remove repository from Specwing</strong>
          <p className="muted small">Forgets its tasks, jobs and rules. Your repository folder and your own branches are never deleted.</p>
        </div>
        <Button kind="danger" icon="trash" onClick={props.onRemove}>Remove…</Button>
      </section>
    </div>
  );
}

export function RemoveRepoDialog({ snap, projectId, onClose, onRemoved }: { snap: Snapshot; projectId: string; onClose: () => void; onRemoved: () => void }) {
  const p = snap.projects.find((x) => x.id === projectId);
  const [cleanup, setCleanup] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!p) return null;
  const tasks = snap.tasks.filter((t) => t.projectId === p.id).length;
  const jobs = snap.jobs.filter((j) => j.projectId === p.id).length;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="alertdialog" aria-labelledby="rm-title">
        <header><h2 id="rm-title">Remove {p.name}?</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button></header>
        <p>Specwing will forget this repository: {tasks} task{tasks === 1 ? '' : 's'}, {jobs} agent job{jobs === 1 ? '' : 's'}, their logs and saved rules. This cannot be undone.</p>
        <p className="muted small mono">{p.root}</p>
        <label className="check"><input type="checkbox" checked={cleanup} onChange={(e) => setCleanup(e.target.checked)} /> Also delete the worktrees and <span className="mono">specwing/*</span> branches Specwing created</label>
        <p className="muted small">{p.isSample ? 'This is the bundled sample; its folder was created by Specwing and is deleted too.' : 'Your repository folder, your files and your own branches are not touched.'}</p>
        {error && <div className="banner banner-warn"><Icon name="warn" size={14} /> <span>{error}</span></div>}
        <footer>
          <Button onClick={onClose}>Cancel</Button>
          <Button kind="danger" icon="trash" disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              await api.removeProject(p.id, cleanup);
              onRemoved();
            } catch (e) {
              setError(cleanError(e));
              setBusy(false);
            }
          }}>{busy ? 'Removing…' : 'Remove repository'}</Button>
        </footer>
      </div>
    </div>
  );
}
