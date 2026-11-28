import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import type { Snapshot, UiState } from '../../../shared/api';
import { api, Button, Icon, ResultBadge, StatusPill, TARGET_TEXT, elapsed, short, timeOf } from '../ui';
import { DiffView } from './DiffView';

type SnapTask = Snapshot['tasks'][number];

export function TaskView(props: {
  taskId: string;
  snapTask: SnapTask;
  ui: UiState;
  setUi: (p: Partial<UiState>) => void;
  eventTick: number;
  logs: Map<string, string>;
  focusRequest: { kind: 'decision' | 'diff' | 'handoff'; n: number } | null;
  onError: (m: string) => void;
  onOpenTerminal?: () => void;
}) {
  const { taskId, ui, setUi, onError } = props;
  const [d, setD] = useState<any>(null);
  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const [selectedShot, setSelectedShot] = useState<string | null>(null);
  const [narrow, setNarrow] = useState(window.innerWidth < 1180);
  const decisionRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      setD(await api.taskDetail(taskId));
    } catch (e) {
      onError((e as Error).message);
    }
  }, [taskId, onError]);

  useEffect(() => {
    void load();
  }, [load, props.eventTick]);

  // Keep elapsed time live while working.
  const [, setNow] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setNow((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < 1180);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (props.focusRequest?.kind === 'decision') decisionRef.current?.querySelector<HTMLElement>('input,button,textarea')?.focus();
  }, [props.focusRequest]);

  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await load();
    } catch (e) {
      onError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
    }
  };

  if (!d) return <div className="loading">Loading task…</div>;
  const t = d.task;
  const failedRow = d.criteria.find((c: any) => c.result === 'failed');
  const pr = d.receipts.find((r: any) => r.kind === 'pull_request' && r.url);
  const staging = d.receipts.find((r: any) => r.kind === 'staging' && r.url && r.status === 'done');
  const working = ['queued', 'reading', 'defining', 'planning', 'implementing', 'verifying', 'repairing', 'reviewing', 'delivering'].includes(t.status);
  const openDecision = d.decisions.find((x: any) => !x.answer);
  const showInspector = !narrow;
  const centerTabs: [UiState['evidenceTab'] | 'inspector', string][] = [
    ['record', 'Acceptance record'], ['history', 'Run history'], ['checks', 'Checks'], ['report', 'Report'],
  ];
  if (narrow) centerTabs.splice(1, 0, ['diff', 'Diff & evidence']);

  return (
    <div className="task-layout" style={{ gridTemplateColumns: showInspector ? `1fr 4px ${ui.inspectorWidth}px` : '1fr' }}>
      <section className="task-center">
        <header className="task-head">
          <div className="task-title-row">
            <EditableTitle value={t.title} onSave={(v) => act(() => api.renameTask(t.id, v))} />
            <StatusPill status={t.status} />
          </div>
          <p className="goal ellipsis-2">{t.brief.split('\n')[0]}</p>
          <dl className="facts">
            <div><dt>Owner now</dt><dd>{t.currentOwner ?? (working ? 'Runner' : t.status === 'awaiting_decision' ? 'You' : '—')}</dd></div>
            <div><dt>Revision</dt><dd className="mono" title={t.candidateSha ?? ''}>{short(t.candidateSha)}{t.baseSha && <span className="muted"> on {short(t.baseSha)}</span>}</dd></div>
            <div><dt>Target</dt><dd>{TARGET_TEXT[t.target]}{t.target === 'staging' ? ' · Local staging' : ''}</dd></div>
            <div><dt>Criteria</dt><dd>{d.summary.passed + d.summary.manual} of {d.summary.n} verified</dd></div>
            <div><dt>Elapsed</dt><dd className="mono">{elapsed(d.elapsedMs)}</dd></div>
            <div><dt>Cost</dt><dd>{d.cost}</dd></div>
          </dl>
          {t.nextAction && !openDecision && (
            <div className={`next ${['blocked', 'interrupted', 'failed', 'paused'].includes(t.status) ? 'next-amber' : ''}`} ref={decisionRef}>
              <Icon name={t.status === 'delivered' ? 'eye' : 'warn'} />
              <span>{t.nextAction}</span>
              {['blocked', 'interrupted', 'failed', 'paused'].includes(t.status) && (
                <Button small kind="primary" icon="retry" onClick={() => act(() => api.retryTask(t.id))}>{t.status === 'paused' ? 'Resume' : 'Retry'}</Button>
              )}
            </div>
          )}
          <div className="task-actions">
            {working && <Button small icon="pause" onClick={() => act(() => api.pauseTask(t.id))} title="Stop after the current safe checkpoint">Pause</Button>}
            {working && <Button small kind="danger" icon="stop" onClick={() => act(() => api.cancelAttempt(t.id))}>Cancel</Button>}
            {pr && <Button small icon="external" onClick={() => void api.openExternal(pr.url)}>Open pull request</Button>}
            {staging && <Button small icon="eye" onClick={() => setUi({ inspectorTab: 'preview' })}>Preview staging</Button>}
            {t.candidateSha && <Button small icon="download" onClick={() => act(() => api.exportPatch(t.id))}>Export patch</Button>}
            {t.status === 'delivered' && <Button small icon="download" onClick={() => act(() => api.saveReport(t.id))}>Save report</Button>}
            {t.branch && <Button small kind="ghost" icon="branch" onClick={() => void api.copyText(t.branch)} title="Copy branch name">{t.branch}</Button>}
            {t.worktree && <Button small kind="ghost" icon="copy" onClick={() => void api.copyText(t.worktree)}>Copy worktree path</Button>}
            {props.onOpenTerminal && <Button small icon="terminal" onClick={props.onOpenTerminal} title="Live output and a shell in this task's worktree">Terminal</Button>}
            <Button small kind="ghost" icon="external" onClick={() => void api.openSystemTerminal({ kind: 'task', id: t.id }).then((ok) => !ok && onError('Could not open a system terminal. Choose another one in Settings.'))} title="Open your own terminal in the worktree">System terminal</Button>
            {failedRow && <Button small kind="ghost" icon="x" onClick={() => document.getElementById(`crit-${failedRow.id}`)?.scrollIntoView({ block: 'center' })}>Jump to failed row</Button>}
          </div>
        </header>

        {openDecision && <DecisionCard ref={decisionRef} decision={openDecision} onAnswer={(answer, save) => act(() => api.answerDecision({ decisionId: openDecision.id, answer, saveAsRule: save }))} />}

        <div className="tabs" role="tablist">
          {centerTabs.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={ui.evidenceTab === id} className={ui.evidenceTab === id ? 'active' : ''} onClick={() => setUi({ evidenceTab: id as UiState['evidenceTab'] })}>
              {label}
              {id === 'record' && d.summary.failed > 0 && <span className="count red">{d.summary.failed}</span>}
            </button>
          ))}
        </div>
        <div className="tab-body">
          {ui.evidenceTab === 'record' && (
            <AcceptanceRecord d={d} onOpenRun={(id) => { setSelectedRun(id); setUi({ inspectorTab: 'check' }); }} onOpenShot={(id) => { setSelectedShot(id); setUi({ inspectorTab: 'screenshot' }); }} onAccept={(cid, reason) => act(() => api.acceptCriterion({ taskId: t.id, criterionId: cid, by: 'Owner', reason }))} />
          )}
          {ui.evidenceTab === 'history' && <History d={d} />}
          {ui.evidenceTab === 'checks' && <ChecksList d={d} onOpen={(id) => { setSelectedRun(id); setUi({ inspectorTab: 'check' }); }} />}
          {ui.evidenceTab === 'report' && <Report md={d.reportMarkdown} onCopy={() => void api.copyText(d.reportMarkdown)} />}
          {ui.evidenceTab === ('diff' as any) && narrow && <Inspector d={d} ui={ui} setUi={setUi} selectedRun={selectedRun} setSelectedRun={setSelectedRun} selectedShot={selectedShot} setSelectedShot={setSelectedShot} focusRequest={props.focusRequest} onError={onError} reload={load} />}
        </div>
        <Drawer open={ui.drawerOpen} onToggle={() => setUi({ drawerOpen: !ui.drawerOpen })} text={props.logs.get(t.id) ?? ''} attempts={d.attempts} />
      </section>
      {showInspector && <InspectorResizer width={ui.inspectorWidth} onWidth={(w) => setUi({ inspectorWidth: w })} />}
      {showInspector && <Inspector d={d} ui={ui} setUi={setUi} selectedRun={selectedRun} setSelectedRun={setSelectedRun} selectedShot={selectedShot} setSelectedShot={setSelectedShot} focusRequest={props.focusRequest} onError={onError} reload={load} />}
    </div>
  );
}

function EditableTitle({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  if (!editing) return <h1 className="task-title" onDoubleClick={() => setEditing(true)} title="Double-click to rename">{value}</h1>;
  return (
    <input className="title-input" autoFocus value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { setEditing(false); if (v.trim() && v !== value) onSave(v.trim()); }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setV(value); setEditing(false); } }} />
  );
}

const DecisionCard = function DecisionCard({ decision, onAnswer, ref }: { decision: any; onAnswer: (a: string, save: boolean) => void; ref: Ref<HTMLDivElement> }) {
  const [choice, setChoice] = useState<string>(decision.choices[0] ?? '');
  const [other, setOther] = useState('');
  const [save, setSave] = useState(true);
  return (
    <div className="decision" ref={ref} role="group" aria-label="Decision needed">
      <div className="decision-q"><Icon name="question" /> <strong>{decision.question}</strong></div>
      <div className="decision-choices">
        {decision.choices.map((c: string) => (
          <label key={c} className={choice === c ? 'selected' : ''}>
            <input type="radio" name={`d-${decision.id}`} checked={choice === c} onChange={() => setChoice(c)} /> {c}
          </label>
        ))}
        <label className={choice === '__other' ? 'selected' : ''}>
          <input type="radio" name={`d-${decision.id}`} checked={choice === '__other'} onChange={() => setChoice('__other')} />
          <input className="other" placeholder="Something else…" value={other} onFocus={() => setChoice('__other')} onChange={(e) => setOther(e.target.value)} />
        </label>
      </div>
      <div className="decision-foot">
        <label className="check"><input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} /> Save as a repository rule so future tasks reuse it</label>
        <Button kind="primary" onClick={() => onAnswer(choice === '__other' ? other : choice, save)} disabled={choice === '__other' && !other.trim()}>Answer and continue</Button>
      </div>
    </div>
  );
};

function AcceptanceRecord({ d, onOpenRun, onOpenShot, onAccept }: { d: any; onOpenRun: (id: string) => void; onOpenShot: (id: string) => void; onAccept: (id: string, reason: string) => void }) {
  const [accepting, setAccepting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  if (!d.criteria.length) return <div className="empty">Acceptance criteria appear once the analyst has read the ticket and the repository.</div>;
  const shots = d.artifacts.filter((a: any) => a.kind === 'screenshot');
  return (
    <div className="record">
      <div className="record-head">
        <span>Customer intent</span>
        <span>Evidence at <span className="mono">{short(d.task.candidateSha)}</span></span>
      </div>
      {d.criteria.map((c: any) => {
        const run = d.checks.find((r: any) => r.id === c.evidenceId);
        const myShots = shots.filter((s: any) => (s.data?.criteria ?? []).includes(c.id) && s.revision === c.checkedRevision);
        const missingShot = c.visual && !myShots.length;
        return (
          <div key={c.id} id={`crit-${c.id}`} className={`crit crit-${c.result}`}>
            <div className="crit-intent">
              <span className="crit-id mono">{c.id}</span>
              <div>
                <div className="crit-behavior">{c.behavior}</div>
                <div className="muted small">Evidence needed: {c.evidenceNeeded}</div>
              </div>
            </div>
            <div className="crit-evidence">
              <ResultBadge result={c.result} />
              <div className="crit-links">
                {run && <button className="link" onClick={() => onOpenRun(run.id)}><Icon name="terminal" size={12} /> {run.checkId} check run{run.steps ? ' · flow steps' : ''}</button>}
                {myShots.map((s: any) => (
                  <button key={s.id} className="link" onClick={() => onOpenShot(s.id)}>
                    <Icon name="eye" size={12} /> {s.label.startsWith('Failure') ? 'failure screenshot' : `${s.label.startsWith('Local staging') ? 'staging ' : ''}screenshot · ${s.label.match(/"([^"]+)"/)?.[1] ?? 'view'}`}
                  </button>
                ))}
                {missingShot && <span className="warn-text small"><Icon name="warn" size={12} /> No browser screenshot for this visual criterion</span>}
                {c.staleReason && <span className="warn-text small">Stale: {c.staleReason}</span>}
                {c.result === 'accepted_manually' && <span className="small">Accepted by {c.manualBy}: {c.manualReason}</span>}
              </div>
              <span className="mono muted small" title={c.checkedRevision ?? ''}>{short(c.checkedRevision)}</span>
              {c.result !== 'passed' && c.result !== 'accepted_manually' && (accepting === c.id ? (
                <span className="accept-form">
                  <input autoFocus placeholder="Reason for manual acceptance" value={reason} onChange={(e) => setReason(e.target.value)} />
                  <Button small kind="primary" disabled={!reason.trim()} onClick={() => { onAccept(c.id, reason); setAccepting(null); setReason(''); }}>Accept</Button>
                </span>
              ) : (
                <button className="link small" onClick={() => setAccepting(c.id)}>Accept manually…</button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const VISIBLE_KINDS = new Set(['assigned', 'status', 'read', 'acceptance', 'decision', 'rule_saved', 'rule_applied', 'plan', 'worktree', 'attempt', 'attempt_done', 'revision', 'check', 'repair', 'review', 'review_note', 'delivery', 'report', 'manual_accept', 'retry', 'recovered', 'reconciled', 'policy', 'budget', 'error', 'warning', 'progress']);

function History({ d }: { d: any }) {
  const [showProgress, setShowProgress] = useState(false);
  const events = d.events.filter((e: any) => VISIBLE_KINDS.has(e.kind) && (showProgress || e.kind !== 'progress'));
  return (
    <div className="history">
      <label className="check small"><input type="checkbox" checked={showProgress} onChange={(e) => setShowProgress(e.target.checked)} /> Show worker progress messages</label>
      <ol className="timeline">
        {events.map((e: any) => (
          <li key={e.seq} className={`ev ev-${e.kind}`}>
            <span className="mono muted small">{timeOf(e.at)}</span>
            <span className="ev-kind">{e.kind.replace('_', ' ')}</span>
            <span className="ev-msg">{e.message}{e.data?.simulated ? <em className="sim"> simulated</em> : null}</span>
          </li>
        ))}
      </ol>
      <h3>Attempts</h3>
      <table className="grid">
        <thead><tr><th>Step</th><th>Worker</th><th>Provider</th><th>Model</th><th>Result</th><th>Started</th></tr></thead>
        <tbody>
          {d.attempts.map((a: any) => (
            <tr key={a.id}>
              <td className="mono">{a.step}</td>
              <td>{a.workerName}{a.workerVersion ? <span className="muted"> v{a.workerVersion}</span> : null}</td>
              <td>{a.provider}{a.simulated ? <em className="sim"> simulated</em> : null}</td>
              <td>{a.model ?? 'unknown'}{a.model && !a.modelCertain ? <span className="muted"> (not confirmed by provider)</span> : null}</td>
              <td>{a.status}</td>
              <td className="mono small">{timeOf(a.startedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ChecksList({ d, onOpen }: { d: any; onOpen: (id: string) => void }) {
  if (!d.checks.length) return <div className="empty">Checks run after the first candidate revision exists.</div>;
  return (
    <table className="grid">
      <thead><tr><th>Check</th><th>Revision</th><th>Result</th><th>Duration</th><th /></tr></thead>
      <tbody>
        {d.checks.map((c: any) => (
          <tr key={c.id} className={c.revision === d.task.candidateSha ? '' : 'old'}>
            <td>{c.checkId}</td>
            <td className="mono">{short(c.revision)}{c.revision !== d.task.candidateSha && <span className="muted"> (earlier)</span>}</td>
            <td><span className={`result result-${c.status === 'passed' ? 'passed' : c.status === 'failed' ? 'failed' : 'unverified'}`}>{c.status}</span>{c.blockedReason && <div className="small warn-text">{c.blockedReason}</div>}</td>
            <td className="mono">{(c.durationMs / 1000).toFixed(1)}s</td>
            <td><button className="link" onClick={() => onOpen(c.id)}>Open log</button></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Report({ md, onCopy }: { md: string; onCopy: () => void }) {
  return (
    <div className="report">
      <div className="report-actions"><Button small icon="copy" onClick={onCopy}>Copy GitHub Markdown</Button></div>
      <pre className="md">{md}</pre>
    </div>
  );
}

function Drawer({ open, onToggle, text, attempts }: { open: boolean; onToggle: () => void; text: string; attempts: any[] }) {
  const [filter, setFilter] = useState('');
  const shown = useMemo(() => (filter ? text.split('\n').filter((l) => l.toLowerCase().includes(filter.toLowerCase())).join('\n') : text), [text, filter]);
  const pre = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (pre.current) pre.current.scrollTop = pre.current.scrollHeight;
  }, [shown, open]);
  return (
    <div className={`drawer ${open ? 'open' : ''}`}>
      <button className="drawer-bar" onClick={onToggle} aria-expanded={open}>
        <Icon name="terminal" size={14} /> Run output <span className="muted small">· output only, not interactive · {attempts.length} attempts</span>
        <span className="grow" />
        {open ? '▾' : '▴'}
      </button>
      {open && (
        <div className="drawer-body">
          <div className="drawer-tools">
            <input placeholder="Filter lines" value={filter} onChange={(e) => setFilter(e.target.value)} />
            <Button small icon="copy" onClick={() => void api.copyText(shown)}>Copy</Button>
          </div>
          <pre ref={pre} className="log">{shown || 'Output from workers and checks appears here while this window is open. Full logs are kept with each attempt and check run.'}</pre>
        </div>
      )}
    </div>
  );
}

function InspectorResizer({ width, onWidth }: { width: number; onWidth: (w: number) => void }) {
  const start = useRef<{ x: number; w: number } | null>(null);
  useEffect(() => {
    const move = (e: MouseEvent) => {
      if (start.current) onWidth(Math.max(360, Math.min(980, start.current.w + (start.current.x - e.clientX))));
    };
    const up = () => (start.current = null);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
  }, [onWidth]);
  return <div className="resizer" onMouseDown={(e) => (start.current = { x: e.clientX, w: width })} role="separator" aria-orientation="vertical" />;
}

function Inspector(p: {
  d: any; ui: UiState; setUi: (x: Partial<UiState>) => void; selectedRun: string | null; setSelectedRun: (id: string | null) => void; selectedShot: string | null; setSelectedShot: (id: string | null) => void;
  focusRequest: { kind: string; n: number } | null; onError: (m: string) => void; reload: () => Promise<void>;
}) {
  const { d, ui, setUi } = p;
  const staging = d.receipts.find((r: any) => r.kind === 'staging' && r.url && r.status === 'done');
  const tabs: [UiState['inspectorTab'], string][] = [['diff', 'Diff'], ['check', 'Check result'], ['screenshot', 'Screenshots'], ['preview', 'Preview']];
  return (
    <aside className="inspector">
      <div className="tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={ui.inspectorTab === id} className={ui.inspectorTab === id ? 'active' : ''} onClick={() => setUi({ inspectorTab: id })}>{label}</button>
        ))}
      </div>
      <div className="inspector-body">
        {ui.inspectorTab === 'diff' && <DiffView d={d} onError={p.onError} reload={p.reload} focusRequest={p.focusRequest} />}
        {ui.inspectorTab === 'check' && <CheckInspector d={d} runId={p.selectedRun ?? d.checks[d.checks.length - 1]?.id ?? null} onSelect={p.setSelectedRun} onShot={(id) => { p.setSelectedShot(id); setUi({ inspectorTab: 'screenshot' }); }} />}
        {ui.inspectorTab === 'screenshot' && <Screens d={d} selected={p.selectedShot} onSelect={p.setSelectedShot} />}
        {ui.inspectorTab === 'preview' && (staging ? <Preview url={staging.url} revision={staging.deployedRevision} /> : <div className="empty">A preview is available once the task is delivered to Local staging.</div>)}
      </div>
    </aside>
  );
}

function CheckInspector({ d, runId, onSelect, onShot }: { d: any; runId: string | null; onSelect: (id: string) => void; onShot: (id: string) => void }) {
  const run = d.checks.find((c: any) => c.id === runId);
  const [log, setLog] = useState('');
  const [filter, setFilter] = useState('');
  useEffect(() => {
    if (run) void api.checkLog(run.id).then(setLog);
  }, [run?.id]);
  if (!run) return <div className="empty">No check has run yet.</div>;
  const shots = d.artifacts.filter((a: any) => a.kind === 'screenshot' && a.data?.checkRunId === run.id);
  const shown = filter ? log.split('\n').filter((l) => l.toLowerCase().includes(filter.toLowerCase())).join('\n') : log;
  return (
    <div className="check-insp">
      <select value={run.id} onChange={(e) => onSelect(e.target.value)}>
        {d.checks.map((c: any) => <option key={c.id} value={c.id}>{c.checkId} · {c.status} · {short(c.revision)}</option>)}
      </select>
      <div className="check-summary">
        <span className={`result result-${run.status === 'passed' ? 'passed' : run.status === 'failed' ? 'failed' : 'unverified'}`}>{run.status}</span>
        <span className="mono">{short(run.revision, 10)}</span>
        <span className="muted">{(run.durationMs / 1000).toFixed(1)}s · exit {run.exitCode ?? '—'}</span>
      </div>
      {run.blockedReason && <div className="banner banner-warn"><Icon name="warn" /> {run.blockedReason}</div>}
      {run.steps && (
        <ol className="steps">
          {run.steps.map((s: any) => (
            <li key={`${s.flow}-${s.step}`} className={`step step-${s.status}`}>
              <Icon name={s.status === 'passed' ? 'check' : s.status === 'failed' ? 'x' : 'dot'} size={12} />
              <span>{s.description}</span>
              {s.criteria.length > 0 && <span className="mono small muted">{s.criteria.join(', ')}</span>}
              {s.error && <pre className="step-error">{s.error}</pre>}
              {s.screenshot && <button className="link small" onClick={() => { const a = shots.find((x: any) => x.path === s.screenshot); if (a) onShot(a.id); }}>screenshot</button>}
            </li>
          ))}
        </ol>
      )}
      <div className="drawer-tools">
        <input placeholder="Filter log" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <Button small icon="copy" onClick={() => void api.copyText(shown)}>Copy</Button>
      </div>
      <pre className="log">{shown}</pre>
    </div>
  );
}

function Screens({ d, selected, onSelect }: { d: any; selected: string | null; onSelect: (id: string) => void }) {
  const shots = d.artifacts.filter((a: any) => a.kind === 'screenshot');
  const cur = shots.find((s: any) => s.id === selected) ?? shots[shots.length - 1];
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(null);
    if (cur) void api.artifactImage(cur.id).then(setSrc);
  }, [cur?.id]);
  if (!shots.length) return <div className="empty">Browser checks save screenshots here, tied to the revision they were taken at.</div>;
  return (
    <div className="screens">
      <select value={cur.id} onChange={(e) => onSelect(e.target.value)}>
        {shots.map((s: any) => <option key={s.id} value={s.id}>{short(s.revision)} · {s.label}</option>)}
      </select>
      <div className="muted small">Criteria: {(cur.data?.criteria ?? []).join(', ') || '—'} · revision <span className="mono">{short(cur.revision, 10)}</span>{cur.revision !== d.task.candidateSha && <strong className="warn-text"> · earlier revision</strong>}</div>
      {src ? <img className="shot" src={src} alt={cur.label} /> : <div className="empty">Loading…</div>}
    </div>
  );
}

function Preview({ url, revision }: { url: string; revision: string | null }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const place = () => {
      const r = el.getBoundingClientRect();
      void api.showPreview({ url, bounds: { x: r.left, y: r.top, width: r.width, height: r.height } });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    window.addEventListener('resize', place);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', place);
      void api.hidePreview();
    };
  }, [url]);
  return (
    <div className="preview">
      <div className="preview-bar">
        <span className="pill pill-done">Local staging</span>
        <span className="mono ellipsis">{url}</span>
        <span className="mono muted">serving {short(revision)}</span>
        <Button small icon="external" onClick={() => void api.openExternal(url)}>Open in browser</Button>
      </div>
      <div className="preview-host" ref={host}>
        {api.platform === 'web-harness' && <iframe title="Local staging preview" src={url} sandbox="allow-scripts allow-same-origin allow-forms" />}
      </div>
    </div>
  );
}
