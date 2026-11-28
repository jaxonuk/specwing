import { useEffect, useMemo, useState } from 'react';
import type { Dashboard, Snapshot } from '../../../shared/api';
import { api, Button, Icon, ROLE_COLOR, ago, elapsed, initials } from '../ui';

// Series colors validated for the dark surface (dataviz validator: CVD ΔE 31.5, contrast ≥ 3:1).
const SERIES = { input: '#4C6FFF', output: '#e76624' };

export function fmt(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e4) return `${Math.round(n / 1e3)}k`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(Math.round(n));
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/** Stacked daily tokens: input + output, one axis, 2px surface gap, rounded data end, hover per day. */
function TokensByDay({ days }: { days: Dashboard['byDay'] }) {
  const [hover, setHover] = useState<number | null>(null);
  const Wd = 720;
  const Hd = 220;
  const pad = { l: 44, r: 8, t: 8, b: 26 };
  const max = niceMax(Math.max(...days.map((d) => d.input + d.output)));
  const band = (Wd - pad.l - pad.r) / days.length;
  const bw = Math.min(24, band * 0.6);
  const y = (v: number) => pad.t + (Hd - pad.t - pad.b) * (1 - v / max);
  const ticks = [0, max / 2, max];
  const h = hover !== null ? days[hover]! : null;
  return (
    <div className="viz">
      <div className="viz-legend"><span><i style={{ background: SERIES.input }} /> Input</span><span><i style={{ background: SERIES.output }} /> Output</span></div>
      <div className="viz-wrap">
        <svg viewBox={`0 0 ${Wd} ${Hd}`} className="viz-svg" role="img" aria-label="Tokens per day, last 14 days" onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={Wd - pad.r} y1={y(t)} y2={y(t)} className="viz-grid" />
              <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className="viz-axis">{fmt(t)}</text>
            </g>
          ))}
          {days.map((d, i) => {
            const x = pad.l + i * band + (band - bw) / 2;
            const yIn = y(d.input);
            const yOut = y(d.input + d.output);
            const base = y(0);
            const inH = Math.max(0, base - yIn);
            const outH = Math.max(0, yIn - yOut - (d.input && d.output ? 2 : 0));
            const r = 4;
            const top = d.output ? yOut : yIn;
            const rounded = (yy: number, hh: number) => `M${x},${yy + hh}V${yy + Math.min(r, hh)}Q${x},${yy} ${x + Math.min(r, bw / 2)},${yy}H${x + bw - Math.min(r, bw / 2)}Q${x + bw},${yy} ${x + bw},${yy + Math.min(r, hh)}V${yy + hh}Z`;
            return (
              <g key={d.day} className={hover === i ? 'viz-hot' : ''}>
                <rect x={pad.l + i * band} y={pad.t} width={band} height={Hd - pad.t - pad.b} className="viz-hit" onMouseEnter={() => setHover(i)} />
                {d.output > 0 && outH > 0 && <path d={rounded(top, outH)} fill={SERIES.output} pointerEvents="none" />}
                {d.input > 0 && inH > 0 && (d.output > 0 ? <rect x={x} y={yIn} width={bw} height={inH} fill={SERIES.input} pointerEvents="none" /> : <path d={rounded(yIn, inH)} fill={SERIES.input} pointerEvents="none" />)}
                {(i % 2 === 1 || days.length <= 7) && <text x={x + bw / 2} y={Hd - 8} textAnchor="middle" className="viz-axis">{d.day.slice(5).replace('-', '/')}</text>}
              </g>
            );
          })}
        </svg>
        {h && (
          <div className="viz-tip" style={{ left: `${((pad.l + (hover! + 0.5) * band) / Wd) * 100}%` }}>
            <strong>{h.day}</strong>
            <span><i style={{ background: SERIES.input }} /> Input {fmt(h.input)}</span>
            <span><i style={{ background: SERIES.output }} /> Output {fmt(h.output)}</span>
            <span className="muted">{h.runs} run{h.runs === 1 ? '' : 's'}{h.cost ? ` · $${h.cost.toFixed(2)}` : ''}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** Horizontal bars, one series: tokens per agent, value label at the bar end. */
function TokensByAgent({ rows }: { rows: Dashboard['byAgent'] }) {
  const max = Math.max(1, ...rows.map((r) => r.input + r.output));
  return (
    <ul className="hbars">
      {rows.map((r) => {
        const v = r.input + r.output;
        return (
          <li key={r.workerId} title={`${r.name}: input ${fmt(r.input)}, output ${fmt(r.output)}, ${r.runs} runs${r.cost ? `, $${r.cost.toFixed(2)}` : ''}`}>
            <span className="hb-who"><span className="ac-avatar xs" style={{ ['--role' as any]: ROLE_COLOR[r.role ?? 'developer'] }}>{initials(r.name)}</span> {r.name}</span>
            <span className="hb-track"><span className="hb-bar" style={{ width: `${(v / max) * 100}%` }} /></span>
            <span className="hb-val mono">{v ? fmt(v) : '—'}</span>
            <span className="hb-meta muted small">{r.runs} run{r.runs === 1 ? '' : 's'}{r.simulated ? ` · ${r.simulated} sim` : ''}{r.cost ? ` · $${r.cost.toFixed(2)}` : ''}</span>
          </li>
        );
      })}
    </ul>
  );
}

const STATUS_GROUP: [string, string, string[]][] = [
  ['Working', 'work', ['queued', 'reading', 'defining', 'planning', 'implementing', 'verifying', 'repairing', 'reviewing', 'delivering']],
  ['Needs you', 'decision', ['awaiting_decision', 'blocked', 'interrupted', 'paused']],
  ['Delivered', 'done', ['delivered']],
  ['Failed', 'bad', ['failed']],
  ['Canceled', 'idle', ['canceled']],
];

export function DashboardView({ snap, onOpenTask, onOpenJob }: { snap: Snapshot; onOpenTask: (id: string) => void; onOpenJob: (id: string) => void }) {
  const [d, setD] = useState<Dashboard | null>(null);
  const [table, setTable] = useState(false);
  const load = () => void api.dashboard().then(setD).catch(() => undefined);
  useEffect(load, [snap.cursor, snap.jobs.length, snap.activity.length]);

  const totalTokens = d ? d.totals.input + d.totals.output : 0;
  const groups = useMemo(() => (d ? STATUS_GROUP.map(([label, tone, ss]) => ({ label, tone, n: ss.reduce((a, s) => a + (d.tasks.byStatus[s] ?? 0), 0) })) : []), [d]);
  if (!d) return <div className="dashboard"><div className="loading">Loading…</div></div>;
  const taskTotal = Math.max(1, d.tasks.total);

  return (
    <div className="dashboard">
      <header className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">Usage, throughput and what your agents have been doing. Tokens and cost come from what Claude Code and Codex report for each run.</p>
        </div>
        <Button icon="refresh" onClick={load}>Refresh</Button>
      </header>

      <div className="kpis">
        <div className="kpi"><span>Tokens used</span><strong>{fmt(totalTokens)}</strong><em>{fmt(d.totals.input)} in · {fmt(d.totals.output)} out</em></div>
        <div className="kpi"><span>Cache reads</span><strong>{fmt(d.totals.cache)}</strong><em>reused prompt tokens</em></div>
        <div className="kpi"><span>Spend</span><strong>{d.totals.costRuns ? `$${d.totals.cost.toFixed(2)}` : '—'}</strong><em>{d.totals.costRuns ? `from ${d.totals.costRuns} runs that reported cost` : 'no run reported cost yet'}</em></div>
        <div className="kpi"><span>Runs</span><strong>{d.totals.runs}</strong><em>{d.totals.live} live · {d.totals.simulated} simulated · {d.totals.failed} failed</em></div>
        <div className="kpi"><span>Delivered</span><strong>{d.tasks.delivered}</strong><em>{d.tasks.verified} fully verified · {d.jobs.byStatus.done ?? 0} jobs done</em></div>
        <div className="kpi"><span>Median to delivery</span><strong>{d.tasks.medianDeliveryMs !== null ? elapsed(d.tasks.medianDeliveryMs) : '—'}</strong><em>{d.tasks.repairRounds} automatic repairs</em></div>
      </div>

      <div className="dash-grid">
        <section className="card span2">
          <div className="card-head"><h2>Tokens per day</h2><span className="muted small">last 14 days</span><button className="link small" onClick={() => setTable(!table)}>{table ? 'Chart' : 'Table'}</button></div>
          {totalTokens === 0 && !table ? (
            <div className="empty">No token usage recorded yet. Live Claude Code and Codex runs report tokens here; {d.totals.simulated} simulated demo run{d.totals.simulated === 1 ? '' : 's'} so far.</div>
          ) : table ? (
            <table className="grid">
              <thead><tr><th>Day</th><th>Input</th><th>Output</th><th>Cache reads</th><th>Runs</th><th>Cost</th></tr></thead>
              <tbody>{d.byDay.map((x) => <tr key={x.day}><td>{x.day}</td><td>{fmt(x.input)}</td><td>{fmt(x.output)}</td><td>{fmt(x.cache)}</td><td>{x.runs}</td><td>{x.cost ? `$${x.cost.toFixed(2)}` : '—'}</td></tr>)}</tbody>
            </table>
          ) : <TokensByDay days={d.byDay} />}
        </section>

        <section className="card">
          <div className="card-head"><h2>Tasks</h2><span className="muted small">{d.tasks.total} total</span></div>
          <div className="seg-bar" role="img" aria-label="Tasks by status">
            {groups.filter((g) => g.n).map((g) => <span key={g.label} className={`sb-${g.tone}`} style={{ flexGrow: g.n }} title={`${g.label}: ${g.n}`} />)}
          </div>
          <ul className="status-list">
            {groups.map((g) => <li key={g.label}><span className={`pill pill-${g.tone}`}>{g.label}</span><span className="grow" /><strong>{g.n}</strong><span className="muted small">{Math.round((g.n / taskTotal) * 100)}%</span></li>)}
          </ul>
          <div className="card-head sub"><h2>Direct jobs</h2><span className="muted small">{d.jobs.total} total · {d.jobs.filesChanged} files changed</span></div>
          <ul className="status-list">
            {(['running', 'done', 'failed', 'canceled'] as const).map((s) => <li key={s}><span className={`pill pill-${s === 'running' ? 'work' : s === 'done' ? 'done' : s === 'failed' ? 'bad' : 'idle'}`}>{s[0]!.toUpperCase() + s.slice(1)}</span><span className="grow" /><strong>{d.jobs.byStatus[s] ?? 0}</strong></li>)}
          </ul>
        </section>

        <section className="card span2">
          <div className="card-head"><h2>Tokens by agent</h2><span className="muted small">input + output, all time</span></div>
          {d.byAgent.length ? <TokensByAgent rows={d.byAgent} /> : <div className="empty">No runs yet.</div>}
        </section>

        <section className="card">
          <div className="card-head"><h2>By provider & model</h2></div>
          <table className="grid compact">
            <thead><tr><th>Provider</th><th>Runs</th><th>Tokens</th><th>Cost</th></tr></thead>
            <tbody>
              {d.byProvider.map((p) => <tr key={p.provider}><td>{p.provider === 'fixture' ? 'Demo fixture' : p.provider}</td><td>{p.runs}</td><td>{fmt(p.input + p.output)}</td><td>{p.costRuns ? `$${p.cost.toFixed(2)}` : '—'}</td></tr>)}
              {d.byModel.map((m) => <tr key={m.model} className="sub-row"><td className="mono small">{m.model}</td><td>{m.runs}</td><td>{fmt(m.input + m.output)}</td><td>{m.costRuns ? `$${m.cost.toFixed(2)}` : '—'}</td></tr>)}
            </tbody>
          </table>
          {d.byProject.length > 0 && (
            <>
              <div className="card-head sub"><h2>By repository</h2></div>
              <table className="grid compact"><tbody>{d.byProject.map((p) => <tr key={p.projectId}><td className="ellipsis">{p.name}</td><td>{p.runs} runs</td><td>{fmt(p.input + p.output)}</td></tr>)}</tbody></table>
            </>
          )}
        </section>

        <section className="card span3">
          <div className="card-head"><h2>Recent activity</h2></div>
          {d.feed.length === 0 ? <div className="empty">Nothing yet.</div> : (
            <ul className="feed">
              {d.feed.map((f, i) => (
                <li key={i}>
                  <button onClick={() => (f.job ? onOpenJob(f.ref) : onOpenTask(f.ref))}>
                    <Icon name={f.job ? 'bolt' : f.kind === 'decision' ? 'question' : f.kind === 'revision' ? 'branch' : f.kind === 'error' ? 'warn' : 'dot'} size={13} />
                    <span className="feed-title ellipsis">{f.title ?? '—'}</span>
                    <span className="feed-text ellipsis">{f.text}</span>
                    <span className="muted small">{ago(f.at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
