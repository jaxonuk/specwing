import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Snapshot, Worker, AgentActivity, AgentProfile } from '../../../shared/api';
import { Button, Chip, Icon, ROLE_COLOR, ROLE_LABEL, ago, initials } from '../ui';
import { PixelAgent, PixelCooler, PixelDesk, PixelPlant, PixelServer, PixelSofa, defaultProfile } from './pixel';

const W = 1080;
const CELL_W = 132;
const CELL_H = 132;
const HALL = 64;

interface Room { id: string; label: string; x: number; w: number; row: 0 | 1 | 2; roles: string[]; floor: string; empty?: string }
const ROOMS: Room[] = [
  { id: 'planning', label: 'Planning', x: 16, w: 300, row: 0, roles: ['analyst', 'project_manager'], floor: 'carpet-violet', empty: 'Hire a BA or PM' },
  { id: 'build', label: 'Build', x: 332, w: 448, row: 0, roles: ['developer'], floor: 'wood', empty: 'Hire developers' },
  { id: 'qa', label: 'QA lab', x: 796, w: 268, row: 0, roles: ['qa'], floor: 'tile', empty: 'Hire a QA engineer' },
  { id: 'review', label: 'Review', x: 16, w: 300, row: 1, roles: ['reviewer'], floor: 'carpet-rose', empty: 'Hire a code reviewer' },
  { id: 'shipping', label: 'Shipping & ops', x: 332, w: 268, row: 1, roles: ['reporter', 'devops'], floor: 'wood', empty: 'Hire DevOps or a reporter' },
  { id: 'lounge', label: 'Lounge', x: 616, w: 448, row: 1, roles: [], floor: 'carpet-teal' },
  { id: 'design', label: 'Design studio', x: 16, w: 448, row: 2, roles: ['designer', 'graphic'], floor: 'carpet-rose', empty: 'Hire a UI/UX or brand designer' },
  { id: 'motion', label: 'Motion lab', x: 480, w: 300, row: 2, roles: ['motion'], floor: 'tile', empty: 'Hire a motion & video producer' },
  { id: 'content', label: 'Content & data', x: 796, w: 268, row: 2, roles: ['writer', 'data'], floor: 'carpet-violet', empty: 'Hire a writer or data analyst' },
];
const roomOf = (role: string) => ROOMS.find((r) => r.roles.includes(role)) ?? ROOMS.find((r) => r.id === 'build')!;

const STEP_TEXT = (a: AgentActivity) => {
  if (a.state === 'waiting') return a.step === 'blocked' ? 'Blocked' : 'Needs you';
  if (a.kind === 'job') return ({ designer: 'Designing', graphic: 'Designing', motion: 'Rendering', writer: 'Writing', data: 'Analyzing', devops: 'Shipping' } as Record<string, string>)[a.role] ?? 'Direct job';
  if (a.step === 'analyst') return 'Defining acceptance';
  if (a.step === 'plan') return 'Planning';
  if (a.step.startsWith('attempt')) return 'Implementing';
  if (a.step.startsWith('repair')) return 'Repairing';
  if (a.step === 'review') return 'Reviewing';
  if (a.step === 'report') return 'Reporting';
  return a.step;
};

const tag = (w: Worker, p: AgentProfile) => (p.title || w.name).toUpperCase().replace(/\s+/g, '_').slice(0, 14);

interface Spot { cx: number; top: number; tagY: number; desk?: { x: number; y: number }; at: 'desk' | 'lounge' }

export function StudioView(props: {
  snap: Snapshot;
  selected: string[];
  setSelected: (ids: string[]) => void;
  lastLine: (workerId: string) => string;
  tick: number;
  onAssign: (workerIds: string[]) => void;
  onOutput: (a: AgentActivity) => void;
  onEdit: (workerId: string) => void;
  onHire: () => void;
  onBuildTeam: () => void;
  onEditLoadout: (workerId: string) => void;
  onQuickActions: () => void;
}) {
  const { snap, selected } = props;
  const workers = useMemo(() => snap.workers.filter((w) => !w.archived), [snap.workers]);
  const activity = useMemo(() => new Map(snap.activity.map((a) => [a.workerId, a])), [snap.activity]);
  const profile = (w: Worker) => snap.profiles[w.id] ?? defaultProfile(w.id);
  const conn = (w: Worker) => snap.connections.find((c) => c.id === w.connectionId);

  // ------------------------------------------------------------ geometry (grows with the team)
  const geo = useMemo(() => {
    const members = (r: Room) => workers.filter((w) => roomOf(w.role).id === r.id);
    const cols = (r: Room) => Math.max(1, Math.floor((r.w - 20) / CELL_W));
    const need = (r: Room) => 74 + Math.ceil(Math.max(1, members(r).length) / cols(r)) * CELL_H;
    const idle = workers.filter((w) => w.active && !activity.has(w.id));
    const lounge = ROOMS.find((r) => r.id === 'lounge')!;
    const loungeCols = Math.max(1, Math.floor((lounge.w - 90) / 108));
    const top = Math.max(250, ...ROOMS.filter((r) => r.row === 0).map(need));
    const bottom = Math.max(270, ...ROOMS.filter((r) => r.row === 1 && r.id !== 'lounge').map(need), 150 + Math.ceil(Math.max(1, idle.length) / loungeCols) * 100);
    const third = Math.max(230, ...ROOMS.filter((r) => r.row === 2).map(need));
    const y0 = 16;
    const y1 = y0 + top + HALL;
    const y2 = y1 + bottom + HALL;
    const H = y2 + third + 16;
    const roomY = (r: Room) => (r.row === 0 ? y0 : r.row === 1 ? y1 : y2);
    const roomH = (r: Room) => (r.row === 0 ? top : r.row === 1 ? bottom : third);
    const spots = new Map<string, Spot>();
    const desks = new Map<string, { x: number; y: number }>();
    for (const r of ROOMS) {
      const ms = members(r);
      const c = cols(r);
      ms.forEach((w, i) => {
        const col = i % c;
        const row = Math.floor(i / c);
        const used = Math.min(c, ms.length);
        const dx = r.x + (r.w - used * CELL_W) / 2 + col * CELL_W + 6;
        const dy = roomY(r) + 86 + row * CELL_H;
        desks.set(w.id, { x: dx, y: dy });
      });
    }
    let n = 0;
    for (const w of workers) {
      const d = desks.get(w.id)!;
      if (activity.has(w.id) || !w.active) spots.set(w.id, { cx: d.x + 60, top: d.y - 40, tagY: d.y + 86, desk: d, at: 'desk' });
      else {
        const col = n % loungeCols;
        const row = Math.floor(n++ / loungeCols);
        const cx = lounge.x + 66 + col * 108;
        const y = y1 + 118 + row * 100;
        spots.set(w.id, { cx, top: y - 76, tagY: y + 2, at: 'lounge' });
      }
    }
    const you = { cx: 566, y: y1 - HALL / 2 + 26 };
    const counts = new Map(ROOMS.map((r) => [r.id, members(r).length]));
    return { H, y0, y1, y2, top, bottom, third, roomY, roomH, spots, desks, lounge, you, counts };
  }, [workers, activity]);

  // walking & typing animation frames
  const prev = useRef(new Map<string, string>());
  const [walking, setWalking] = useState<Set<string>>(new Set());
  useEffect(() => {
    const moved: string[] = [];
    for (const [id, s] of geo.spots) {
      const before = prev.current.get(id);
      if (before && before !== s.at) moved.push(id);
      prev.current.set(id, s.at);
    }
    if (!moved.length) return;
    setWalking((x) => new Set([...x, ...moved]));
    const t = setTimeout(() => setWalking((x) => new Set([...x].filter((i) => !moved.includes(i)))), 1500);
    return () => clearTimeout(t);
  }, [geo]);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setFrame((f) => (f + 1) % 2), 320);
    return () => clearInterval(t);
  }, []);

  // fit to panel
  const host = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ scale: 0.7, left: 0, top: 0 });
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const measure = () => {
      const scale = Math.max(0.3, Math.min(el.clientWidth / W, el.clientHeight / geo.H));
      setFit({ scale, left: Math.max(0, (el.clientWidth - W * scale) / 2), top: Math.max(0, (el.clientHeight - geo.H * scale) / 2) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [geo.H]);

  const toggle = (id: string, additive: boolean) => {
    if (additive) props.setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
    else props.setSelected(selected.length === 1 && selected[0] === id ? [] : [id]);
  };

  const working = workers.filter((w) => activity.get(w.id) && activity.get(w.id)!.state !== 'waiting');
  const waiting = workers.filter((w) => activity.get(w.id)?.state === 'waiting');
  const idleIds = workers.filter((w) => w.active && !activity.has(w.id)).map((w) => w.id);
  const queued = snap.tasks.filter((t) => t.status === 'queued').length;
  const delivered = snap.tasks.filter((t) => t.status === 'delivered').length + snap.jobs.filter((j) => j.status === 'done').length;
  const recentDone = new Set(snap.jobs.filter((j) => j.status === 'done' && j.endedAt && Date.now() - Date.parse(j.endedAt) < 8000).map((j) => j.workerId));
  const sel = workers.filter((w) => selected.includes(w.id));
  const pm = workers.find((w) => w.role === 'project_manager' && w.active);

  // assignment links: you → direct jobs, PM → pipeline steps
  const links = snap.activity.filter((a) => a.state !== 'waiting').map((a) => {
    const to = geo.spots.get(a.workerId);
    if (!to) return null;
    const fromPm = a.kind === 'task' && pm && pm.id !== a.workerId ? geo.spots.get(pm.id) : null;
    const from = fromPm ? { x: fromPm.cx, y: fromPm.top + 40 } : { x: geo.you.cx, y: geo.you.y - 40 };
    return { id: `${a.workerId}-${a.refId}`, from, to: { x: to.cx, y: to.top + 36 }, label: a.kind === 'job' ? 'ASSIGN JOB' : 'ASSIGN TASK', role: workers.find((w) => w.id === a.workerId)?.role ?? 'developer' };
  }).filter((x): x is NonNullable<typeof x> => !!x);

  return (
    <div className="studio">
      <header className="page-head studio-head">
        <div>
          <h1>Studio</h1>
          <p className="muted">Your team at work. Click to select, Ctrl+click for several, double-click to open the agent's work.</p>
        </div>
        <div className="studio-actions">
          <span className="legend"><i className="lg-work" /> {working.length} working</span>
          {waiting.length > 0 && <span className="legend"><i className="lg-wait" /> {waiting.length} waiting on you</span>}
          <span className="legend"><i className="lg-idle" /> {idleIds.length} idle</span>
          <Button small icon="team" onClick={props.onBuildTeam}>Build team</Button>
          <Button small icon="plus" onClick={props.onHire}>Hire agent</Button>
          <Button small onClick={() => props.setSelected(idleIds)} disabled={!idleIds.length}>Select idle</Button>
          <Button small icon="bolt" onClick={props.onQuickActions}>Quick actions</Button>
          <Button kind="primary" icon="send" onClick={() => props.onAssign(selected)} disabled={!selected.length}>
            {selected.length > 1 ? `Assign job to ${selected.length}` : 'Assign job'}
          </Button>
        </div>
      </header>
      <div className="studio-body">
        <div className="office-host px" ref={host} onClick={(e) => e.target === e.currentTarget && props.setSelected([])}>
          <div className="office" style={{ width: W, height: geo.H, left: fit.left, top: fit.top, transform: `scale(${fit.scale})` }}
            onClick={(e) => (e.target as HTMLElement).dataset.floor && props.setSelected([])} data-floor="1">
            {ROOMS.map((r) => (
              <div key={r.id} className={`px-room floor-${r.floor}`} style={{ left: r.x, top: geo.roomY(r), width: r.w, height: geo.roomH(r) }} data-floor="1">
                <span className="px-sign">{r.label}</span>
                {r.empty && !geo.counts.get(r.id) && (
                  <button className="px-empty" onClick={(e) => { e.stopPropagation(); props.onBuildTeam(); }}>+ {r.empty}</button>
                )}
              </div>
            ))}
            <div className="px-hall" style={{ top: geo.y0 + geo.top, height: HALL }} data-floor="1" />
            <div className="px-hall" style={{ top: geo.y1 + geo.bottom, height: HALL }} data-floor="1" />
            <div className="px-abs" style={{ left: 450, top: geo.y2 + geo.third - 56 }}><PixelPlant /></div>

            {/* furniture */}
            <div className="px-board" style={{ left: 24, top: geo.y0 + geo.top - 74 }}>
              <span>TASK QUEUE</span>
              <strong>{queued}</strong>
              <em>{snap.tasks.filter((t) => t.status === 'awaiting_decision').length} need you</em>
            </div>
            <div className="px-abs" style={{ left: 1012, top: geo.y0 + 56 }}><PixelServer on={working.some((w) => w.role === 'qa')} /></div>
            <div className="px-abs" style={{ left: 640, top: geo.y1 + geo.bottom - 74 }}><PixelSofa width={92} /></div>
            <div className="px-abs" style={{ left: 640, top: geo.y1 + 66 }}><PixelSofa width={70} /></div>
            <div className="px-abs" style={{ left: 1010, top: geo.y1 + 50 }}><PixelCooler /></div>
            <div className="px-abs" style={{ left: 30, top: geo.y1 + geo.bottom - 56 }}><PixelPlant /></div>
            <div className="px-abs" style={{ left: 746, top: geo.y0 + geo.top - 56 }}><PixelPlant /></div>
            <div className="px-abs" style={{ left: 1022, top: geo.y1 + geo.bottom - 56 }}><PixelPlant /></div>
            <div className="px-boxes" style={{ left: 346, top: geo.y1 + geo.bottom - 52 }}>
              {Array.from({ length: Math.min(10, delivered) }, (_, i) => <i key={i} />)}
              <span>{delivered} SHIPPED</span>
            </div>

            {/* you: the owner who hands out jobs */}
            <div className="px-agent you" style={{ left: geo.you.cx - 24, top: geo.you.y - 76 }}>
              <PixelAgent profile={{ title: 'You', skin: 1, hair: 0, hairStyle: 0 }} shirt="#E8AD59" pose="stand" />
            </div>
            <span className="px-tag you" style={{ left: geo.you.cx, top: geo.you.y + 2 }}>YOU</span>

            {/* desks */}
            {workers.map((w, i) => {
              const d = geo.desks.get(w.id)!;
              const a = activity.get(w.id);
              return (
                <div key={`desk-${w.id}`} className="px-abs px-desk-wrap" style={{ left: d.x, top: d.y }}>
                  <PixelDesk on={!!a && a.state !== 'waiting'} accent={ROLE_COLOR[w.role] ?? '#4C6FFF'} variant={i} />
                </div>
              );
            })}

            {/* agents */}
            {workers.map((w) => {
              const s = geo.spots.get(w.id)!;
              const a = activity.get(w.id);
              const pose = walking.has(w.id) ? 'walk' : a && a.state !== 'waiting' && s.at === 'desk' ? 'type' : 'stand';
              return (
                <button key={w.id} className={`px-agent ${s.at} ${selected.includes(w.id) ? 'selected' : ''} ${w.active ? '' : 'paused'}`}
                  style={{ left: s.cx - 24, top: s.top, ['--role' as any]: ROLE_COLOR[w.role] }}
                  onClick={(e) => { e.stopPropagation(); toggle(w.id, e.ctrlKey || e.metaKey || e.shiftKey); }}
                  onDoubleClick={(e) => { e.stopPropagation(); if (a) props.onOutput(a); else props.onEdit(w.id); }}
                  title={`${w.name} · ${ROLE_LABEL[w.role]} · ${conn(w)?.label ?? 'no connection'}`} aria-pressed={selected.includes(w.id)}>
                  <PixelAgent profile={profile(w)} shirt={ROLE_COLOR[w.role] ?? '#4C6FFF'} pose={pose} frame={frame} />
                </button>
              );
            })}

            {/* assignment links */}
            <svg className="px-links" width={W} height={geo.H} aria-hidden="true">
              {links.map((l) => {
                const mx = (l.from.x + l.to.x) / 2;
                const my = (l.from.y + l.to.y) / 2;
                return (
                  <g key={l.id} style={{ ['--role' as any]: ROLE_COLOR[l.role] }}>
                    <line x1={l.from.x} y1={l.from.y} x2={l.to.x} y2={l.to.y} className="px-link-glow" />
                    <line x1={l.from.x} y1={l.from.y} x2={l.to.x} y2={l.to.y} className="px-link" />
                    <g transform={`translate(${mx},${my})`}>
                      <rect x={-44} y={-10} width={88} height={18} className="px-link-tag" />
                      <text x={0} y={3} textAnchor="middle" className="px-link-text">{l.label}</text>
                    </g>
                  </g>
                );
              })}
            </svg>

            {/* tags and bubbles above everything */}
            {workers.map((w) => {
              const s = geo.spots.get(w.id)!;
              const a = activity.get(w.id);
              const line = a && a.state !== 'waiting' ? props.lastLine(w.id) : '';
              return (
                <div key={`ov-${w.id}`} className="px-over" style={{ left: s.cx, top: s.top }}>
                  {a?.state === 'waiting' ? (
                    <button className="px-q" onClick={() => props.onOutput(a)} title={`${a.title}: ${STEP_TEXT(a)}`}>?</button>
                  ) : a ? (
                    <span className="px-bubble" style={{ ['--role' as any]: ROLE_COLOR[w.role] }}>
                      <strong>{STEP_TEXT(a).toUpperCase()}</strong>
                      <span className="ellipsis">{a.title}</span>
                      {line && <span className="px-bubble-line ellipsis">{line}</span>}
                    </span>
                  ) : recentDone.has(w.id) ? (
                    <span className="px-done">✓ DONE!</span>
                  ) : !w.active ? <span className="px-zzz">Zz</span> : null}
                  <span className={`px-tag ${selected.includes(w.id) ? 'sel' : ''}`} style={{ top: s.tagY - s.top, ['--role' as any]: ROLE_COLOR[w.role] }}
                    onClick={(e) => { e.stopPropagation(); toggle(w.id, e.ctrlKey || e.metaKey || e.shiftKey); }}>
                    {tag(w, profile(w))}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <aside className="studio-panel">
          {sel.length ? (
            <>
              <div className="panel-head">
                <strong>{sel.length} selected</strong>
                <button className="link small" onClick={() => props.setSelected([])}>Clear</button>
              </div>
              <div className="agent-cards">
                {sel.map((w) => {
                  const a = activity.get(w.id);
                  const c = conn(w);
                  const lo = snap.loadouts[w.id] ?? { skills: [], mcp: [] };
                  const p = profile(w);
                  const recent = snap.jobs.filter((j) => j.workerId === w.id).slice(0, 3);
                  return (
                    <div key={w.id} className="agent-card" style={{ ['--role' as any]: ROLE_COLOR[w.role] }}>
                      <div className="ac-head">
                        <span className="ac-sprite"><PixelAgent profile={p} shirt={ROLE_COLOR[w.role] ?? '#4C6FFF'} scale={2.4} /></span>
                        <div className="grow">
                          <strong>{w.name}</strong>
                          <div className="muted small">{p.title || ROLE_LABEL[w.role]} · {c?.label ?? 'no connection'}{w.model ? ` · ${w.model}` : ''}</div>
                        </div>
                        <span className={`pill ${a?.state === 'waiting' ? 'pill-decision' : a ? 'pill-work' : w.active ? 'pill-idle' : 'pill-decision'}`}>{a?.state === 'waiting' ? 'Waiting' : a ? 'Working' : w.active ? 'Idle' : 'Paused'}</span>
                      </div>
                      {a && (
                        <button className="ac-now" onClick={() => props.onOutput(a)}>
                          <Icon name={a.kind === 'job' ? 'bolt' : 'branch'} size={12} /> <span className="ellipsis">{STEP_TEXT(a)} · {a.title}</span> <span className="muted small">{ago(a.startedAt)}</span>
                        </button>
                      )}
                      <div className="perm-row">
                        {w.operations.map((o) => <span key={o} className="perm">{o.replace('_', ' ')}</span>)}
                      </div>
                      <div className="ac-chips">
                        {lo.skills.map((s) => <span key={s} className="mini-chip"><Icon name="sparkle" size={10} /> {s}</span>)}
                        {lo.mcp.map((m) => <span key={m} className="mini-chip mcp"><Icon name="plug" size={10} /> {m}</span>)}
                      </div>
                      {recent.length > 0 && (
                        <ul className="ac-jobs">
                          {recent.map((j) => <li key={j.id}><span className={`dot ${j.status === 'running' ? 'pulse' : j.status === 'done' ? 'tone-delivered' : 'tone-failed'}`} /> <span className="ellipsis">{j.title}</span> <span className="muted small">{ago(j.createdAt)}</span></li>)}
                        </ul>
                      )}
                      <div className="ac-actions">
                        <Button small icon="gear" onClick={() => props.onEdit(w.id)}>Edit & permissions</Button>
                        <Button small icon="sparkle" onClick={() => props.onEditLoadout(w.id)}>Loadout</Button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="panel-foot">
                <Button kind="primary" icon="send" onClick={() => props.onAssign(selected)} disabled={sel.some((w) => !w.active)}>
                  {sel.length > 1 ? `Assign one job to each (${sel.length})` : `Assign job to ${sel[0]!.name}`}
                </Button>
                <p className="muted small">Each agent works independently in its own worktree and branch.</p>
              </div>
            </>
          ) : (
            <>
              <div className="panel-head"><strong>Live work</strong></div>
              {snap.activity.length === 0 ? (
                <div className="empty small">Everyone is in the lounge. Select agents and assign a job, or start a quick action.</div>
              ) : (
                <ul className="live-list">
                  {snap.activity.map((a) => {
                    const w = workers.find((x) => x.id === a.workerId);
                    return (
                      <li key={`${a.kind}-${a.refId}-${a.workerId}`}>
                        <button onClick={() => props.onOutput(a)}>
                          <span className="ac-avatar sm" style={{ ['--role' as any]: ROLE_COLOR[w?.role ?? 'developer'] }}>{initials(w?.name ?? '?')}</span>
                          <span className="grow ellipsis"><strong>{w?.name}</strong> · {STEP_TEXT(a)}<br /><span className="muted small">{a.title}</span></span>
                          <span className={`muted small ${a.state === 'waiting' ? 'warn-text' : ''}`}>{a.state === 'waiting' ? 'answer' : ago(a.startedAt)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="panel-head"><strong>Team · {workers.length}</strong><button className="link small" onClick={props.onHire}>+ Hire</button></div>
              <div className="roster">
                {workers.map((w) => (
                  <Chip key={w.id} on={false} onClick={() => props.setSelected([w.id])}>
                    <span className="roster-dot" style={{ background: ROLE_COLOR[w.role] }} /> {w.name}
                  </Chip>
                ))}
              </div>
              <p className="muted small tip"><Icon name="keyboard" size={12} /> Ctrl+click agents to build a team for one job, then press <strong>Assign job</strong>.</p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
