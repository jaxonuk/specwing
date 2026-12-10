// One piece of work a member did: the brief, what they said, the changed files and the live log.
import { useEffect, useState } from 'react';
import type { AgentJob, Snapshot } from '../../../shared/api';
import { parseUnifiedDiff, type DiffFileView } from '../../../shared/diff';
import { api, Icon, ROLE_COLOR, ago, cleanError } from '../ui';
import { Portrait } from './MemberPanel';
import { defaultProfile } from '../views/pixel';

export function JobDrawer(props: { snap: Snapshot; jobId: string; log: string; tick: number; onClose: () => void; onTerminal: (j: AgentJob) => void; onChange: () => Promise<void>; onError: (m: string) => void }) {
  const { snap } = props;
  const j = snap.jobs.find((x) => x.id === props.jobId);
  const [tab, setTab] = useState<'result' | 'files' | 'log'>('result');
  const [files, setFiles] = useState<DiffFileView[] | null>(null);
  const [log, setLog] = useState('');
  useEffect(() => {
    if (!j) return;
    if (j.status !== 'running' && j.headSha) void api.jobDiff(j.id).then((d) => setFiles(parseUnifiedDiff(d.diff))).catch(() => setFiles([]));
    else setFiles([]);
    void api.jobLog(j.id).then(setLog).catch(() => undefined);
  }, [j?.id, j?.status]);
  if (!j) return null;
  const w = snap.workers.find((x) => x.id === j.workerId);
  const text = (props.log || log).replace(/\x1b\[[0-9;]*m/g, '');
  const act = async (fn: () => Promise<unknown>, close = false) => {
    try {
      await fn();
      await props.onChange();
      if (close) props.onClose();
    } catch (e) {
      props.onError(cleanError(e));
    }
  };
  const reviewed = snap.office.reviewed.includes(j.id);
  return (
    <div className="jd-back" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <aside className="jd" role="dialog" aria-label={j.title}>
        <header className="jd-head">
          {w && <Portrait profile={snap.profiles[w.id] ?? defaultProfile(w.id)} shirt={ROLE_COLOR[w.role] ?? '#888'} size={44} />}
          <div className="grow">
            <h2>{j.title}</h2>
            <p className="muted small">{j.workerName} · {j.status === 'running' ? `working for ${ago(j.createdAt).replace(' ago', '')}` : `${j.status} ${ago(j.endedAt ?? j.createdAt)}`}{j.simulated ? ' · simulated' : ''}{j.branch ? ` · ${j.branch}` : ''}</p>
          </div>
          <button className="icon-btn" onClick={props.onClose} aria-label="Close"><Icon name="x" size={15} /></button>
        </header>
        <nav className="member-tabs">
          <button className={tab === 'result' ? 'on' : ''} onClick={() => setTab('result')}>Result</button>
          <button className={tab === 'files' ? 'on' : ''} onClick={() => setTab('files')}>Files{j.filesChanged ? ` · ${j.filesChanged}` : ''}</button>
          <button className={tab === 'log' ? 'on' : ''} onClick={() => setTab('log')}>Work log</button>
        </nav>
        <div className="jd-body">
          {tab === 'result' && (
            <div className="jd-result">
              <h3>The brief</h3>
              <p className="pre">{j.prompt}</p>
              <h3>{j.status === 'running' ? 'Progress' : `What ${j.workerName} says`}</h3>
              <p className="pre">{j.summary || text.trim().split('\n').slice(-6).join('\n') || 'Working…'}</p>
            </div>
          )}
          {tab === 'files' && (
            <div className="files">
              {files === null && <p className="muted">Loading…</p>}
              {files?.length === 0 && <p className="muted">{j.status === 'running' ? 'Files show up when the work is finished.' : 'No files were changed.'}</p>}
              {files?.map((f) => (
                <details key={f.path} className="jd-file" open={files.length < 4}>
                  <summary><Icon name={f.isNew ? 'plus' : f.isDeleted ? 'trash' : 'pen'} size={12} /> {f.path}</summary>
                  <pre className="jd-diff">{f.binary ? 'Binary file' : f.hunks.map((h) => [h.header, ...h.lines.map((l) => `${l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' '}${l.text}`)].join('\n')).join('\n')}</pre>
                </details>
              ))}
            </div>
          )}
          {tab === 'log' && <pre className="work-log tall" data-tick={props.tick}>{text || 'No output yet.'}</pre>}
        </div>
        <footer className="jd-foot">
          {j.status === 'running' ? (
            <>
              <button className="btn btn-sm" onClick={() => props.onTerminal(j)}><Icon name="terminal" size={13} /> Terminal</button>
              <span className="grow" />
              <button className="btn btn-sm btn-danger" onClick={() => void act(() => api.cancelJob(j.id))}>Stop</button>
            </>
          ) : (
            <>
              {j.cwd && <button className="btn btn-sm" onClick={() => void api.openFolder({ kind: 'job', id: j.id })}><Icon name="folder" size={13} /> Open folder</button>}
              {j.headSha && <button className="btn btn-sm" onClick={() => void act(() => api.exportJobPatch(j.id))}><Icon name="download" size={13} /> Save as patch</button>}
              <span className="grow" />
              {j.branch && <button className="btn btn-sm btn-ghost btn-danger" onClick={() => { if (confirm('Throw this work away? The copy and its branch are deleted.')) void act(() => api.discardJob(j.id, true), true); }}>Discard</button>}
              {!reviewed && <button className="btn btn-sm btn-primary" onClick={() => void act(() => api.markReviewed([j.id]), true)}>Looks good</button>}
            </>
          )}
        </footer>
      </aside>
    </div>
  );
}
