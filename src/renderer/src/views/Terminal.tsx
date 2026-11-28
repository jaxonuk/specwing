import { useEffect, useMemo, useRef, useState } from 'react';
import type { Snapshot, WorkspaceScope } from '../../../shared/api';
import { api, Icon, cleanError } from '../ui';

export interface TermTab {
  id: string;
  kind: 'project' | 'job' | 'task';
  refId: string; // project, job or task id
  title: string;
  termId: string; // owner commands typed in this tab stream back under this id
}

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07/g;

function lineClass(l: string): string {
  const t = l.trimStart();
  if (t.startsWith('✓') || /^\[exit 0\b/.test(t)) return 'ok';
  if (t.startsWith('✗') || /^\[exit [1-9]/.test(t) || /\berror\b/i.test(t.slice(0, 40))) return 'bad';
  if (t.startsWith('!') || t.startsWith('■')) return 'warn';
  if (t.startsWith('▸') || t.startsWith('●')) return 'tool';
  if (t.startsWith('↳')) return 'dim';
  if (t.startsWith('[simulated]')) return 'sim';
  if (/^\S.*> /.test(l) || t.startsWith('$ ')) return 'cmd';
  return '';
}

export function scopeForTab(tab: TermTab, snap: Snapshot): WorkspaceScope | null {
  if (tab.kind === 'task') return snap.tasks.some((t) => t.id === tab.refId) ? { kind: 'task', id: tab.refId } : null;
  if (tab.kind === 'job') return snap.jobs.some((j) => j.id === tab.refId) ? { kind: 'job', id: tab.refId } : null;
  return snap.projects.some((p) => p.id === tab.refId) ? { kind: 'project', id: tab.refId } : null;
}

function scopeLabel(scope: WorkspaceScope | null, snap: Snapshot): string {
  if (!scope) return 'no workspace';
  if (scope.kind === 'project') return snap.projects.find((p) => p.id === scope.id)?.name ?? 'repository';
  if (scope.kind === 'task') {
    const t = snap.tasks.find((x) => x.id === scope.id);
    return t?.branch ? `${t.branch}` : t?.title ?? 'task';
  }
  const j = snap.jobs.find((x) => x.id === scope.id);
  return j?.branch ?? (j ? `${snap.projects.find((p) => p.id === j.projectId)?.name ?? ''} (read-only)` : 'job');
}

export function TerminalDock(props: {
  snap: Snapshot;
  tabs: TermTab[];
  active: string | null;
  buffer: (tabId: string) => string;
  tick: number;
  projectId: string | null;
  height: number;
  maximized: boolean;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNewShell: () => void;
  onClear: (id: string) => void;
  onHide: () => void;
  onToggleMax: () => void;
  onResize: (h: number) => void;
  onError: (m: string) => void;
}) {
  const { snap } = props;
  const tab = props.tabs.find((t) => t.id === props.active) ?? props.tabs[0] ?? null;
  const [running, setRunning] = useState<Set<string>>(new Set());
  const [input, setInput] = useState('');
  const [cwds, setCwds] = useState<Record<string, string>>({});
  const history = useRef(new Map<string, string[]>());
  const histPos = useRef(-1);
  const pre = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const scope = tab ? scopeForTab(tab, snap) : null;
  const cwd = tab ? cwds[tab.id] ?? '' : '';
  const text = tab ? props.buffer(tab.id) : '';

  const lines = useMemo(() => {
    const all = text.replace(ANSI, '').replace(/\r(?!\n)/g, '\n').split('\n');
    return all.length > 1500 ? all.slice(-1500) : all;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, props.tick]);

  useEffect(() => {
    if (pre.current && stick.current) pre.current.scrollTop = pre.current.scrollHeight;
  }, [lines, tab?.id]);

  // drag to resize
  const drag = useRef<{ y: number; h: number } | null>(null);
  useEffect(() => {
    const move = (e: MouseEvent) => drag.current && props.onResize(Math.max(140, Math.min(window.innerHeight - 160, drag.current.h + (drag.current.y - e.clientY))));
    const up = () => (drag.current = null);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
  }, [props]);

  const job = tab?.kind === 'job' ? snap.jobs.find((j) => j.id === tab.refId) : null;
  const isRunning = tab ? running.has(tab.termId) : false;

  const runCommand = async () => {
    if (!tab || !scope || !input.trim()) return;
    const cmd = input.trim();
    const h = history.current.get(tab.id) ?? [];
    history.current.set(tab.id, [...h.filter((x) => x !== cmd), cmd].slice(-50));
    histPos.current = -1;
    setInput('');
    if (cmd === 'clear' || cmd === 'cls') return props.onClear(tab.id);
    setRunning((s) => new Set(s).add(tab.termId));
    try {
      const r = await api.runShell({ termId: tab.termId, scope, command: cmd, cwd });
      setCwds((m) => ({ ...m, [tab.id]: r.cwd }));
    } catch (e) {
      props.onError(cleanError(e));
    } finally {
      setRunning((s) => {
        const n = new Set(s);
        n.delete(tab.termId);
        return n;
      });
    }
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!tab) return;
    const h = history.current.get(tab.id) ?? [];
    if (e.key === 'Enter') void runCommand();
    else if (e.key === 'ArrowUp' && h.length) {
      e.preventDefault();
      histPos.current = histPos.current < 0 ? h.length - 1 : Math.max(0, histPos.current - 1);
      setInput(h[histPos.current] ?? '');
    } else if (e.key === 'ArrowDown' && h.length) {
      e.preventDefault();
      histPos.current = histPos.current < 0 ? -1 : histPos.current + 1;
      if (histPos.current >= h.length) histPos.current = -1;
      setInput(histPos.current < 0 ? '' : h[histPos.current] ?? '');
    } else if (e.key === 'c' && e.ctrlKey && isRunning && !window.getSelection()?.toString()) {
      e.preventDefault();
      void api.stopShell(tab.termId);
    }
  };

  const tabIcon = (t: TermTab) => {
    if (t.kind === 'job') {
      const j = snap.jobs.find((x) => x.id === t.refId);
      return <span className={`dot ${j?.status === 'running' ? 'pulse' : j?.status === 'done' ? 'tone-delivered' : j?.status === 'failed' ? 'tone-failed' : 'tone-canceled'}`} />;
    }
    return <Icon name={t.kind === 'task' ? 'branch' : 'repo'} size={12} />;
  };

  return (
    <section className={`terminal-dock ${props.maximized ? 'max' : ''}`} style={{ height: props.maximized ? undefined : props.height }} aria-label="Terminals">
      <div className="term-resize" onMouseDown={(e) => (drag.current = { y: e.clientY, h: props.height })} role="separator" aria-orientation="horizontal" />
      <div className="term-tabs">
        <div className="term-tablist" role="tablist">
          {props.tabs.map((t) => (
            <div key={t.id} role="tab" aria-selected={t.id === tab?.id} className={`term-tab ${t.id === tab?.id ? 'active' : ''}`} onClick={() => props.onSelect(t.id)} onAuxClick={(e) => e.button === 1 && props.onClose(t.id)} title={t.title}>
              {tabIcon(t)}
              <span className="ellipsis">{t.title}</span>
              <button className="icon-btn tiny" aria-label={`Close ${t.title}`} onClick={(e) => { e.stopPropagation(); props.onClose(t.id); }}><Icon name="x" size={11} /></button>
            </div>
          ))}
          <button className="icon-btn" title="Terminal for the current repository" onClick={props.onNewShell}><Icon name="plus" size={14} /></button>
        </div>
        <div className="term-tools">
          {scope && <span className="term-scope mono" title="Commands run here"><Icon name="folder" size={12} /> {scopeLabel(scope, snap)}{cwd ? `/${cwd}` : ''}</span>}
          {job?.status === 'running' && <button className="btn btn-sm btn-danger" onClick={() => void api.cancelJob(job.id)}><Icon name="stop" size={12} /> Cancel job</button>}
          {isRunning && tab && <button className="btn btn-sm" onClick={() => void api.stopShell(tab.termId)}><Icon name="stop" size={12} /> Stop</button>}
          {scope && <button className="icon-btn" title="Open in your system terminal" onClick={() => void api.openSystemTerminal(scope).then((ok) => !ok && props.onError('Could not open a system terminal here. Choose another terminal in Settings.'))}><Icon name="external" size={14} /></button>}
          {scope && <button className="icon-btn" title="Open folder" onClick={() => void api.openFolder(scope)}><Icon name="folder" size={14} /></button>}
          {tab && <button className="icon-btn" title="Copy output" onClick={() => void api.copyText(lines.join('\n'))}><Icon name="copy" size={14} /></button>}
          {tab && <button className="icon-btn" title="Clear" onClick={() => props.onClear(tab.id)}><Icon name="trash" size={14} /></button>}
          <button className="icon-btn" title={props.maximized ? 'Restore' : 'Maximize'} onClick={props.onToggleMax}><Icon name="maximize" size={14} /></button>
          <button className="icon-btn" title="Hide terminal (Ctrl+`)" onClick={props.onHide}><Icon name="chevron-down" size={14} /></button>
        </div>
      </div>
      {tab ? (
        <>
          {job && (
            <div className={`term-banner term-${job.status}`}>
              <strong>{job.title}</strong>
              <span className="muted">· {job.workerName} · {job.mode === 'readonly' ? 'read-only' : job.branch ?? 'preparing worktree'}</span>
              {job.status !== 'running' && job.summary && <span className="ellipsis grow" title={job.summary}>{job.summary}</span>}
              {job.status === 'done' && job.filesChanged > 0 && <span className="pill pill-done">{job.filesChanged} file(s)</span>}
            </div>
          )}
          <div className="term-out" ref={pre} onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
          }}>
            {lines.length <= 1 && !lines[0] ? (
              <div className="term-empty">
                {tab.kind === 'project' ? 'Project terminal. Type a command and press Enter: git, npm, tests… "cd" works inside the repository. For interactive programs use the ↗ button to open your system terminal here.'
                  : 'Output appears here as the work runs. Commands you type run in this worktree.'}
              </div>
            ) : lines.map((l, i) => <div key={i} className={`tl ${lineClass(l)}`}>{l || ' '}</div>)}
          </div>
          <div className={`term-input ${scope ? '' : 'disabled'}`}>
            <span className="mono prompt">{isRunning ? '…' : `${cwd ? cwd + ' ' : ''}›`}</span>
            <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKey} disabled={!scope} spellCheck={false}
              placeholder={scope ? `Run a command in ${scopeLabel(scope, snap)}  (↑ history · Ctrl+C stop)` : 'Open a repository to run commands'} aria-label="Command" />
            <button className="icon-btn" disabled={!scope || !input.trim()} onClick={() => void runCommand()} title="Run"><Icon name="send" size={14} /></button>
          </div>
        </>
      ) : (
        <div className="term-empty pad">No terminals open. Press + for the current repository's terminal.</div>
      )}
    </section>
  );
}
