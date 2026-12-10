// The studio: an isometric floor with a pod per department around the manager's glass office.
// Desks light up while a member works, a question bubble shows when they need you, and an envelope
// flies from the manager to a desk whenever work is handed off.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AgentActivity, Snapshot, Worker } from '../../../shared/api';
import { DEPARTMENTS, ROLE_BY_ID, type DepartmentId } from '../../../shared/roles';
import { ROLE_COLOR, WING_PATH, Icon } from '../ui';
import { defaultProfile } from '../views/pixel';
import { Avatar, type Pose } from './Avatar';
import { IsoBox, IsoTile, OnFloor, OnLeftWall, OnRightWall, iso, pts } from './iso';

export const deptColor = (id: string) => DEPARTMENTS.find((d) => d.id === id)?.color ?? '#94a3b8';

const PALETTE = {
  dark: { floorA: '#1c222d', floorB: '#1f2632', wallL: '#252d3a', wallR: '#2b3444', trim: '#151a22', desk: '#3c4658', deskTop: '#4a566c', window: '#0f1a33', sky: '#1b2a4d', glass: 'rgba(140,170,255,0.10)', glassLine: 'rgba(160,185,255,0.55)', plate: '#e8ad59', plateText: '#1b1f26', label: '#c9d1dd' },
  light: { floorA: '#e8ebf1', floorB: '#e1e5ec', wallL: '#f4f6f9', wallR: '#e6eaf0', trim: '#cfd5df', desk: '#c79f76', deskTop: '#d9b58d', window: '#bfdcff', sky: '#dcecff', glass: 'rgba(76,111,255,0.07)', glassLine: 'rgba(76,111,255,0.45)', plate: '#2c3646', plateText: '#f4f6fa', label: '#3a4354' },
};

const SLOTS: [number, number][] = [[1, 1], [10, 1], [1, 10.5], [19, 1], [19, 10.5], [1, 20], [10, 20], [19, 20]];
const POD_W = 6.6;
const DESK_W = 1.8;
const DESK_D = 0.9;
const MAX_DESKS = 6;

interface Pod { dept: DepartmentId; label: string; members: Worker[]; x: number; y: number; d: number; spare: boolean }

export function poseOf(w: Worker, act: AgentActivity | undefined): Pose {
  if (!w.active) return 'paused';
  if (act?.state === 'waiting') return 'waiting';
  if (act) return 'working';
  return 'idle';
}

export function OfficeView(props: {
  snap: Snapshot; theme: 'dark' | 'light'; selected: string | null; onSelect: (workerId: string) => void; onHire: (dept?: DepartmentId) => void;
  lastLine: (workerId: string) => string; tick: number; children?: ReactNode;
}) {
  const { snap, theme } = props;
  const C = PALETTE[theme];
  const members = snap.workers.filter((w) => !w.archived && w.role !== 'manager');
  const manager = snap.workers.find((w) => w.id === snap.office.managerId) ?? null;
  const act = useMemo(() => new Map(snap.activity.map((a) => [a.workerId, a])), [snap.activity]);
  const profile = (w: Worker) => snap.profiles[w.id] ?? defaultProfile(w.id);

  // ---------------------------------------------------------------- layout
  const pods = useMemo(() => {
    const out: Pod[] = [];
    for (const d of DEPARTMENTS) {
      if (d.id === 'office') continue;
      const list = members.filter((w) => ROLE_BY_ID[w.role]?.department === d.id);
      for (let i = 0; i < list.length; i += MAX_DESKS) {
        const chunk = list.slice(i, i + MAX_DESKS);
        out.push({ dept: d.id, label: i ? `${d.label} ${i / MAX_DESKS + 1}` : d.label, members: chunk, x: 0, y: 0, d: 0, spare: chunk.length < MAX_DESKS });
      }
    }
    out.forEach((p, i) => {
      const slot = SLOTS[i] ?? [1 + ((i - SLOTS.length) % 3) * 9, 29.5 + Math.floor((i - SLOTS.length) / 3) * 9.5];
      const rows = Math.ceil((p.members.length + (p.spare ? 1 : 0)) / 2);
      p.x = slot[0];
      p.y = slot[1];
      p.d = Math.max(4.2, 0.9 + rows * 2.6);
    });
    return out;
  }, [members.map((w) => `${w.id}:${w.role}`).join('|'), JSON.stringify(snap.office.catalog.departments), JSON.stringify(snap.office.catalog.roles)]);

  const F = Math.max(17, ...pods.map((p) => Math.max(p.x + POD_W, p.y + p.d) + 1));
  const deskOf = (pod: Pod, i: number): [number, number] => [pod.x + 0.8 + (i % 2) * 3, pod.y + 0.8 + Math.floor(i / 2) * 2.6];
  const seat = (dx: number, dy: number): [number, number] => iso(dx + DESK_W / 2 + 0.05, dy + DESK_D + 0.62);

  const OFF = { x: 10.6, y: 11, s: 5.2 };
  const mgrSeat = iso(OFF.x + 2.6, OFF.y + 1.55);
  const deskScreen = useMemo(() => {
    const m = new Map<string, [number, number]>();
    for (const p of pods) p.members.forEach((w, i) => { const [dx, dy] = deskOf(p, i); const [sx, sy] = seat(dx, dy); m.set(w.id, [sx, sy - 40]); });
    return m;
  }, [pods]);

  // ---------------------------------------------------------------- envelopes
  const [envelopes, setEnvelopes] = useState<{ id: string; to: [number, number]; color: string }[]>([]);
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const all = snap.office.thread.flatMap((m) => m.handoffs.filter((h) => h.jobId).map((h) => ({ id: h.jobId!, workerId: h.workerId })));
    if (!seen.current) {
      seen.current = new Set(all.map((h) => h.id));
      return;
    }
    const fresh = all.filter((h) => !seen.current!.has(h.id));
    if (!fresh.length) return;
    for (const h of fresh) seen.current.add(h.id);
    const add = fresh.flatMap((h) => {
      const to = deskScreen.get(h.workerId);
      const w = members.find((x) => x.id === h.workerId);
      return to ? [{ id: h.id, to, color: ROLE_COLOR[w?.role ?? ''] ?? '#4C6FFF' }] : [];
    });
    setEnvelopes((e) => [...e, ...add]);
  }, [snap.office.thread, deskScreen]);

  // ---------------------------------------------------------------- pan & zoom
  const bounds = useMemo(() => {
    const [lx] = iso(0, F);
    const [rx] = iso(F, 0);
    const [, ty] = iso(0, 0, 130);
    const [, by] = iso(F, F);
    return { x: lx - 30, y: ty - 10, w: rx - lx + 60, h: (by - ty + 50) * 1.22 };
  }, [F]);
  const [view, setView] = useState(bounds);
  const fitted = useRef(0);
  useEffect(() => {
    if (fitted.current !== F) {
      fitted.current = F;
      setView(bounds);
    }
  }, [bounds, F]);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const toWorld = (cx: number, cy: number) => {
    const r = svg.current!.getBoundingClientRect();
    const s = Math.max(view.w / r.width, view.h / r.height);
    const ox = view.x - (r.width * s - view.w) / 2;
    const oy = view.y - (r.height * s - view.h) / 2;
    return { x: ox + (cx - r.left) * s, y: oy + (cy - r.top) * s, s };
  };
  const onWheel = (e: React.WheelEvent) => {
    const p = toWorld(e.clientX, e.clientY);
    const k = Math.exp(e.deltaY * 0.0012);
    const w = Math.max(bounds.w * 0.3, Math.min(bounds.w * 1.6, view.w * k));
    const f = w / view.w;
    setView({ x: p.x - (p.x - view.x) * f, y: p.y - (p.y - view.y) * f, w, h: view.h * f });
  };
  const onDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) (e.currentTarget as Element).setPointerCapture(e.pointerId);
    d.moved = true;
    const s = toWorld(0, 0).s;
    setView((v) => ({ ...v, x: d.vx - dx * s, y: d.vy - dy * s }));
  };
  const onUp = () => {
    setTimeout(() => (drag.current = null), 0);
  };
  const click = (fn: () => void) => () => {
    if (!drag.current?.moved) fn();
  };

  // ---------------------------------------------------------------- drawing
  const now = new Date();
  const items: { key: number; node: ReactNode }[] = [];

  for (const pod of pods) {
    const color = deptColor(pod.dept);
    pod.members.forEach((w, i) => {
      const [dx, dy] = deskOf(pod, i);
      const a = act.get(w.id);
      const pose = poseOf(w, a);
      const lit = pose === 'working';
      const [sx, sy] = seat(dx, dy);
      const step = lit ? (props.lastLine(w.id) || a?.step || '') : '';
      items.push({
        key: dx + dy + 1.5,
        node: (
          <g key={w.id} className={`desk ${lit ? 'lit' : ''} ${props.selected === w.id ? 'sel' : ''}`} onClick={click(() => props.onSelect(w.id))} role="button" aria-label={`${w.name}, ${ROLE_BY_ID[w.role]?.label}`}>
            <title>{`${w.name} · ${snap.profiles[w.id]?.title || ROLE_BY_ID[w.role]?.title}${a ? ` · ${a.title}` : ' · free'}`}</title>
            {lit && <polygon className="desk-glow" points={pts([[dx - 0.3, dy - 0.2, 0], [dx + DESK_W + 0.3, dy - 0.2, 0], [dx + DESK_W + 0.5, dy + DESK_D + 1.3, 0], [dx - 0.1, dy + DESK_D + 1.3, 0]])} fill={color} />}
            {props.selected === w.id && <ellipse cx={sx} cy={sy} rx={26} ry={12} fill="none" stroke="var(--cobalt-2)" strokeWidth={2} strokeDasharray="5 4" />}
            <IsoBox x={dx} y={dy} w={DESK_W} d={DESK_D} h={20} color={C.desk} topColor={C.deskTop} />
            <IsoBox x={dx + 0.55} y={dy + 0.12} z={20} w={0.75} d={0.12} h={17} color="#20252e" />
            <polygon className="screen" points={pts([[dx + 0.6, dy + 0.24, 22], [dx + 1.25, dy + 0.24, 22], [dx + 1.25, dy + 0.24, 35], [dx + 0.6, dy + 0.24, 35]])} fill={lit ? color : pose === 'waiting' ? '#e8ad59' : '#2f3746'} />
            <IsoBox x={dx + 1.45} y={dy + 0.5} z={20} w={0.22} d={0.22} h={7} color={lit ? '#f4f6fa' : '#8b95a5'} />
            <g transform={`translate(${sx},${sy})`}><Avatar profile={profile(w)} shirt={ROLE_COLOR[w.role] ?? '#888'} pose={pose} /></g>
            <g transform={`translate(${sx},${sy + 18})`} className="nametag">
              <rect x={-38} y={-9} width={76} height={17} rx={8.5} />
              <circle cx={-28} cy={-0.5} r={3} className={`nt-dot nt-${pose}`} />
              <text x={4} y={3.5} textAnchor="middle">{w.name.length > 10 ? `${w.name.slice(0, 9)}…` : w.name}</text>
            </g>
            {lit && step && (
              <g transform={`translate(${sx},${sy - 72})`} className="thought">
                <rect x={-62} y={-11} width={124} height={19} rx={6} />
                <text x={0} y={3}>{step.length > 22 ? `${step.slice(0, 21)}…` : step}</text>
              </g>
            )}
          </g>
        ),
      });
    });
    if (pod.spare) {
      const [dx, dy] = deskOf(pod, pod.members.length);
      items.push({
        key: dx + dy + 1.5,
        node: (
          <g key={`spare-${pod.dept}-${pod.x}`} className="desk spare" onClick={click(() => props.onHire(pod.dept))} role="button" aria-label={`Hire into ${pod.label}`}>
            <title>{`Hire someone into ${pod.label}`}</title>
            <polygon points={pts([[dx, dy, 0], [dx + DESK_W, dy, 0], [dx + DESK_W, dy + DESK_D, 0], [dx, dy + DESK_D, 0]])} fill="none" stroke={color} strokeWidth={1.4} strokeDasharray="5 4" />
            <g transform={`translate(${iso(dx + DESK_W / 2, dy + DESK_D / 2).join(',')})`}>
              <circle r={10} fill={color} opacity={0.9} />
              <path d="M-4.5 0H4.5M0 -4.5V4.5" stroke="#fff" strokeWidth={2} strokeLinecap="round" />
            </g>
          </g>
        ),
      });
    }
  }

  // the manager's glass office
  const busyMgr = manager ? snap.office.thread.some((m) => m.pending) : false;
  const mgrPose: Pose = busyMgr ? 'working' : 'idle';
  const o = OFF;
  items.push({
    key: o.x + o.y,
    node: (
      <g key="office-back">
        <polygon points={pts([[o.x, o.y, 0], [o.x + o.s, o.y, 0], [o.x + o.s, o.y, 58], [o.x, o.y, 58]])} fill={C.glass} stroke={C.glassLine} strokeWidth={1} />
        <polygon points={pts([[o.x, o.y, 0], [o.x, o.y + o.s, 0], [o.x, o.y + o.s, 58], [o.x, o.y, 58]])} fill={C.glass} stroke={C.glassLine} strokeWidth={1} />
        <OnRightWall x={o.x + 0.6} z={44}>
          <g transform="translate(0,0)" opacity={0.9}>
            <path d={WING_PATH} transform="scale(0.16)" fill="var(--cobalt)" />
          </g>
        </OnRightWall>
        {/* a bookshelf against the left glass */}
        <IsoBox x={o.x + 0.1} y={o.y + 3.2} w={0.4} d={1.6} h={40} color="#59473a" />
        {[10, 22, 32].map((z, i) => <IsoBox key={z} x={o.x + 0.5} y={o.y + 3.35 + i * 0.35} z={z} w={0.05} d={0.3} h={7} color={['#e879a6', '#4C6FFF', '#e8ad59'][i]!} />)}
      </g>
    ),
  });
  if (manager) {
    items.push({
      key: o.x + o.y + 3.5,
      node: (
        <g key="manager" className={`desk mgr ${busyMgr ? 'lit' : ''} ${props.selected === manager.id ? 'sel' : ''}`} onClick={click(() => props.onSelect(manager.id))} role="button" aria-label={`${manager.name}, studio manager`}>
          <title>{`${manager.name} · Studio manager${busyMgr ? ' · thinking' : ''}`}</title>
          <g transform={`translate(${mgrSeat[0]},${mgrSeat[1]})`}><Avatar profile={profile(manager)} shirt="#4C6FFF" pose={mgrPose} facing="front" /></g>
          <IsoBox x={o.x + 1.4} y={o.y + 2.1} w={2.6} d={1.0} h={21} color={C.desk} topColor={C.deskTop} />
          <IsoBox x={o.x + 1.7} y={o.y + 2.35} z={21} w={0.9} d={0.55} h={1.5} color="#cfd5df" />
          <IsoBox x={o.x + 3.2} y={o.y + 2.4} z={21} w={0.35} d={0.35} h={9} color="#2f7d55" topColor="#4cc38a" />
        </g>
      ),
    });
  }
  items.push({
    key: o.x + o.y + o.s * 2,
    node: (
      <g key="office-front" className="glass-front" pointerEvents="none">
        <polygon points={pts([[o.x, o.y + o.s, 0], [o.x + o.s - 1.6, o.y + o.s, 0], [o.x + o.s - 1.6, o.y + o.s, 58], [o.x, o.y + o.s, 58]])} fill={C.glass} stroke={C.glassLine} strokeWidth={1} />
        <polygon points={pts([[o.x + o.s, o.y, 0], [o.x + o.s, o.y + o.s, 0], [o.x + o.s, o.y + o.s, 58], [o.x + o.s, o.y, 58]])} fill={C.glass} stroke={C.glassLine} strokeWidth={1} />
        <polyline points={pts([[o.x, o.y + o.s, 58], [o.x + o.s, o.y + o.s, 58], [o.x + o.s, o.y, 58]])} fill="none" stroke={C.glassLine} strokeWidth={2.5} />
        <OnFloor x={o.x + 0.25} y={o.y + o.s + 0.55}>
          <rect x={0} y={-12} width={170} height={20} rx={3} fill={C.plate} />
          <text x={9} y={3} fontSize={11.5} fontWeight={650} fill={C.plateText}>{manager ? `${manager.name} · ${snap.profiles[manager.id]?.title || ROLE_BY_ID.manager?.title || 'Studio manager'}` : 'Studio manager'}</text>
        </OnFloor>
      </g>
    ),
  });

  // plants in the corners
  for (const [px, py] of [[0.4, F - 1.4], [F - 1.4, 0.4]] as [number, number][]) {
    items.push({ key: px + py + 1, node: <Plant key={`plant-${px}-${py}`} x={px} y={py} /> });
  }
  items.sort((a, b) => a.key - b.key);

  // ---------------------------------------------------------------- render
  const vb = `${view.x} ${view.y} ${view.w} ${view.h}`;
  const hh = now.getHours() % 12;
  const mm = now.getMinutes();
  return (
    <div className="ofc">
      <svg ref={svg} className="ofc-svg" viewBox={vb} preserveAspectRatio="xMidYMid meet" onWheel={onWheel} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}>
        <defs>
          <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9" /></filter>
        </defs>
        {/* walls */}
        <polygon points={pts([[0, 0, 0], [0, F, 0], [0, F, 120], [0, 0, 120]])} fill={C.wallL} />
        <polygon points={pts([[0, 0, 0], [F, 0, 0], [F, 0, 120], [0, 0, 120]])} fill={C.wallR} />
        <polygon points={pts([[0, 0, 0], [0, F, 0], [0, F, 8], [0, 0, 8]])} fill={C.trim} />
        <polygon points={pts([[0, 0, 0], [F, 0, 0], [F, 0, 8], [0, 0, 8]])} fill={C.trim} />
        {[3, 7.5, 12, 16.5].filter((x) => x + 3 < F).map((x) => (
          <g key={`wr${x}`}>
            <polygon points={pts([[x, 0, 34], [x + 3, 0, 34], [x + 3, 0, 100], [x, 0, 100]])} fill={C.window} stroke={C.trim} strokeWidth={3} />
            <polygon points={pts([[x + 1.5, 0, 34], [x + 1.5, 0, 100]])} stroke={C.trim} strokeWidth={2} />
            <polygon className="sky" points={pts([[x + 0.2, 0, 70], [x + 2.8, 0, 70], [x + 2.8, 0, 98], [x + 0.2, 0, 98]])} fill={C.sky} opacity={0.6} />
          </g>
        ))}
        {[8, 13].filter((y) => y + 3 < F).map((y) => (
          <polygon key={`wl${y}`} points={pts([[0, y, 34], [0, y + 3, 34], [0, y + 3, 100], [0, y, 100]])} fill={C.window} stroke={C.trim} strokeWidth={3} />
        ))}
        {/* wall clock: schedules run on it */}
        <OnLeftWall y={4.2} z={86}>
          <circle cx={0} cy={0} r={17} fill="#f4f6fa" stroke={C.trim} strokeWidth={3} />
          {Array.from({ length: 12 }, (_, i) => <line key={i} x1={0} y1={-13} x2={0} y2={-11} stroke="#2c3646" strokeWidth={1.4} transform={`rotate(${i * 30})`} />)}
          <line x1={0} y1={0} x2={0} y2={-8} stroke="#1b1f26" strokeWidth={2.2} strokeLinecap="round" transform={`rotate(${hh * 30 + mm / 2})`} />
          <line x1={0} y1={0} x2={0} y2={-12} stroke="#1b1f26" strokeWidth={1.5} strokeLinecap="round" transform={`rotate(${mm * 6})`} />
          <circle r={1.8} fill="var(--cobalt)" />
        </OnLeftWall>
        <OnRightWall x={0.8} z={92}>
          <text x={0} y={0} fontSize={15} fontWeight={700} fill={C.label} opacity={0.85}>{snap.office.workspace.name || 'Your studio'}</text>
        </OnRightWall>
        {/* floor */}
        {Array.from({ length: Math.ceil(F / 2) }, (_, i) => Array.from({ length: Math.ceil(F / 2) }, (_, j) => (
          <IsoTile key={`f${i}-${j}`} x={i * 2} y={j * 2} w={Math.min(2, F - i * 2)} d={Math.min(2, F - j * 2)} fill={(i + j) % 2 ? C.floorA : C.floorB} />
        )))}
        {/* department carpets and plates */}
        {pods.map((p) => (
          <g key={`carpet-${p.dept}-${p.x}-${p.y}`}>
            <IsoTile x={p.x} y={p.y} w={POD_W} d={p.d} fill={deptColor(p.dept)} className="carpet" />
            <IsoTile x={p.x} y={p.y} w={POD_W} d={p.d} fill="none" stroke={deptColor(p.dept)} className="carpet-edge" />
            <OnFloor x={p.x + 0.25} y={p.y + p.d + 0.62}>
              <rect x={0} y={-12} width={Math.max(96, p.label.length * 7.6 + 40)} height={20} rx={3} fill={C.plate} />
              <rect x={7} y={-6} width={8} height={8} rx={2} fill={deptColor(p.dept)} />
              <text x={22} y={3} fontSize={11.5} fontWeight={650} fill={C.plateText}>{p.label} · {p.members.length}</text>
            </OnFloor>
          </g>
        ))}
        <IsoTile x={o.x} y={o.y} w={o.s} d={o.s} fill="var(--cobalt)" className="carpet carpet-mgr" />
        {items.map((it) => it.node)}
        {envelopes.map((e) => (
          <Envelope key={e.id} from={[mgrSeat[0], mgrSeat[1] - 50]} to={e.to} color={e.color} onDone={() => setEnvelopes((l) => l.filter((x) => x.id !== e.id))} />
        ))}
      </svg>
      {!members.length && (
        <div className="ofc-empty">
          <strong>Your studio is empty.</strong>
          <span>Hire the people you need. {manager?.name ?? 'Your manager'} will hand them work.</span>
          <button className="btn btn-primary" onClick={() => props.onHire()}><Icon name="plus" size={14} /> Hire a team member</button>
        </div>
      )}
      <div className="ofc-zoom">
        <button className="icon-btn" title="Zoom in" onClick={() => setView((v) => ({ x: v.x + v.w * 0.1, y: v.y + v.h * 0.1, w: v.w * 0.8, h: v.h * 0.8 }))}><Icon name="plus" size={14} /></button>
        <button className="icon-btn" title="Fit the office" onClick={() => setView(bounds)}><Icon name="maximize" size={14} /></button>
      </div>
      {props.children}
    </div>
  );
}

function Plant({ x, y }: { x: number; y: number }) {
  const [cx, cy] = iso(x + 0.5, y + 0.5, 22);
  return (
    <g pointerEvents="none">
      <IsoBox x={x + 0.15} y={y + 0.15} w={0.7} d={0.7} h={18} color="#b3683f" />
      <circle cx={cx - 7} cy={cy - 6} r={11} fill="#3f9e6a" />
      <circle cx={cx + 7} cy={cy - 9} r={10} fill="#4cc38a" />
      <circle cx={cx} cy={cy - 19} r={10} fill="#3aa26b" />
    </g>
  );
}

/** A letter flying from the manager to a desk along an arc. */
function Envelope({ from, to, color, onDone }: { from: [number, number]; to: [number, number]; color: string; onDone: () => void }) {
  const ref = useRef<SVGGElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const lift = Math.min(160, 60 + Math.hypot(to[0] - from[0], to[1] - from[1]) * 0.25);
    const frames = Array.from({ length: 13 }, (_, i) => {
      const t = i / 12;
      const x = from[0] + (to[0] - from[0]) * t;
      const y = from[1] + (to[1] - from[1]) * t - Math.sin(Math.PI * t) * lift;
      return { transform: `translate(${x}px, ${y}px) rotate(${(t - 0.5) * 24}deg) scale(${1 + Math.sin(Math.PI * t) * 0.35})`, opacity: i === 12 ? 0 : 1 };
    });
    const anim = el.animate(frames, { duration: reduce ? 1 : 1500, easing: 'cubic-bezier(.45,.05,.35,1)', fill: 'forwards' });
    anim.onfinish = onDone;
    return () => anim.cancel();
  }, []);
  return (
    <g ref={ref} style={{ transform: `translate(${from[0]}px, ${from[1]}px)` }} pointerEvents="none">
      <rect x={-11} y={-7.5} width={22} height={15} rx={2} fill="#fbfcfe" stroke={color} strokeWidth={1.6} />
      <path d="M-11 -7 L0 1.5 L11 -7" fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
    </g>
  );
}
