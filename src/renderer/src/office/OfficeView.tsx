// The studio: an isometric floor with a pod per department around the manager's glass office.
// Desks light up while a member works, a question bubble shows when they need you, and an envelope
// flies from the manager to a desk whenever work is handed off.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AgentActivity, Snapshot, Worker } from '../../../shared/api';
import { DEPARTMENTS, ROLE_BY_ID, type DepartmentId } from '../../../shared/roles';
import { ROLE_COLOR, Icon } from '../ui';
import { defaultProfile } from '../views/pixel';
import { Avatar, type Pose } from './Avatar';
import { IsoBox, IsoTile, OnFloor, iso, pts } from './iso';

export const deptColor = (id: string) => DEPARTMENTS.find((d) => d.id === id)?.color ?? '#94a3b8';

const PALETTE = {
  dark: { floor: '#24223d', grid: 'rgba(200,190,255,0.07)', sideL: '#1b1a31', sideR: '#141327', shadow: 'rgba(0,0,0,0.6)', monitor: '#15142a', glass: 'rgba(150,140,255,0.10)', glassLine: 'rgba(170,160,255,0.50)', plate: '#eeedfb', plateText: '#1d1b33', tint: 0.5, base: '#2a2846' },
  light: { floor: '#e9e7f6', grid: 'rgba(110,100,190,0.10)', sideL: '#d8d5ee', sideR: '#c9c5e5', shadow: 'rgba(80,70,150,0.22)', monitor: '#3a3f52', glass: 'rgba(124,116,230,0.08)', glassLine: 'rgba(124,116,230,0.45)', plate: '#1d1b33', plateText: '#ffffff', tint: 0.55, base: '#ffffff' },
};
/** Mix a hex colour towards a base colour (white in daylight, slate at night). */
export function tint(hex: string, t: number, base = '#ffffff') {
  const p = (h: string) => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const [a, b] = [p(hex), p(base)];
  return `#${a.map((v, i) => Math.round(v + (b[i]! - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
const SLAB = 16;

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
  // How many things each member has waiting on the owner: a question, or finished work to look at.
  const forYou = useMemo(() => {
    const m = new Map<string, number>();
    const bump = (id: string) => m.set(id, (m.get(id) ?? 0) + 1);
    const reviewed = new Set(snap.office.reviewed);
    for (const a of snap.activity) if (a.state === 'waiting') bump(a.workerId);
    for (const j of snap.jobs) if (!reviewed.has(j.id) && (j.status === 'done' || j.status === 'failed')) bump(j.workerId);
    return m;
  }, [snap.activity, snap.jobs, snap.office.reviewed]);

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
    const [, ty] = iso(0, 0, 210);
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
  const items: { key: number; node: ReactNode }[] = [];

  for (const pod of pods) {
    const color = deptColor(pod.dept);
    pod.members.forEach((w, i) => {
      const [dx, dy] = deskOf(pod, i);
      const a = act.get(w.id);
      const pose = poseOf(w, a);
      const lit = pose === 'working';
      const [sx, sy] = seat(dx, dy);
      const mine = forYou.get(w.id) ?? 0;
      items.push({
        key: dx + dy + 1.5,
        node: (
          <g key={w.id} className={`desk ${lit ? 'lit' : ''} ${props.selected === w.id ? 'sel' : ''}`} onClick={click(() => props.onSelect(w.id))} role="button" aria-label={`${w.name}, ${ROLE_BY_ID[w.role]?.label}`}>
            <title>{`${w.name} · ${snap.profiles[w.id]?.title || ROLE_BY_ID[w.role]?.title}${a ? ` · ${a.title}` : ' · free'}`}</title>
            {lit && <polygon className="desk-glow" points={pts([[dx - 0.3, dy - 0.2, 0], [dx + DESK_W + 0.3, dy - 0.2, 0], [dx + DESK_W + 0.5, dy + DESK_D + 1.3, 0], [dx - 0.1, dy + DESK_D + 1.3, 0]])} fill={color} />}
            {props.selected === w.id && <ellipse cx={sx} cy={sy} rx={26} ry={12} fill="none" stroke="var(--cobalt-2)" strokeWidth={2} strokeDasharray="5 4" />}
            <IsoBox x={dx} y={dy} w={DESK_W} d={DESK_D} h={20} color={tint(color, C.tint * 0.55, C.base)} topColor={tint(color, C.tint, C.base)} stroke="rgba(40,30,90,0.10)" />
            <IsoBox x={dx + 0.55} y={dy + 0.12} z={20} w={0.75} d={0.12} h={17} color={C.monitor} />
            <polygon className="screen" points={pts([[dx + 0.6, dy + 0.24, 22], [dx + 1.25, dy + 0.24, 22], [dx + 1.25, dy + 0.24, 35], [dx + 0.6, dy + 0.24, 35]])} fill={lit ? tint(color, 0.25) : pose === 'waiting' ? '#f3b85c' : '#525a72'} />
            <IsoBox x={dx + 1.45} y={dy + 0.5} z={20} w={0.22} d={0.22} h={7} color={tint(color, 0.2)} />
            <g transform={`translate(${sx},${sy})`}><Avatar profile={profile(w)} shirt={ROLE_COLOR[w.role] ?? '#888'} pose={pose} /></g>
            <g transform={`translate(${sx},${sy + 18})`} className="nametag">
              <rect x={-44} y={-9} width={88} height={18} rx={9} />
              <circle cx={-34} cy={0} r={3.2} className={`nt-dot nt-${pose}`} style={pose === 'idle' ? { fill: color } : undefined} />
              <text x={4} y={4} textAnchor="middle">{w.name.length > 10 ? `${w.name.slice(0, 9)}…` : w.name}</text>
              {mine > 0 && <g transform="translate(44,-9)"><circle r={7.5} className="nt-badge" /><text y={3.2} textAnchor="middle" className="nt-badge-n">{mine}</text></g>}
            </g>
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
        {/* a whiteboard on the back glass: one bar per member, taller while they work */}
        <IsoBox x={o.x + 1.2} y={o.y + 0.08} z={14} w={3} d={0.06} h={34} color="#fbfbff" stroke="rgba(40,30,90,0.18)" />
        {members.slice(0, 8).map((w, i) => {
          const hgt = act.get(w.id) ? 20 : 8;
          return <polygon key={w.id} points={pts([[o.x + 1.45 + i * 0.33, o.y + 0.07, 18], [o.x + 1.65 + i * 0.33, o.y + 0.07, 18], [o.x + 1.65 + i * 0.33, o.y + 0.07, 18 + hgt], [o.x + 1.45 + i * 0.33, o.y + 0.07, 18 + hgt]])} fill={ROLE_COLOR[w.role] ?? '#7c74e6'} opacity={0.85} />;
        })}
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
          <IsoBox x={o.x + 1.4} y={o.y + 2.1} w={2.6} d={1.0} h={21} color={tint('#7c74e6', C.tint * 0.55, C.base)} topColor={tint('#7c74e6', C.tint + 0.15, C.base)} stroke="rgba(40,30,90,0.10)" />
          <IsoBox x={o.x + 1.7} y={o.y + 2.35} z={21} w={0.9} d={0.55} h={1.5} color="#f4f3fb" />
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
          <rect x={0} y={-12} width={170} height={20} rx={6} fill={C.plate} />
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
  const grid: ReactNode[] = [];
  for (let i = 1; i < F; i += 1) {
    grid.push(<polyline key={`gx${i}`} points={pts([[i, 0, 0], [i, F, 0]])} stroke={C.grid} strokeWidth={1} fill="none" />);
    grid.push(<polyline key={`gy${i}`} points={pts([[0, i, 0], [F, i, 0]])} stroke={C.grid} strokeWidth={1} fill="none" />);
  }
  const [bx, by] = iso(F, F);
  const [lx] = iso(0, F);
  const [rx] = iso(F, 0);
  return (
    <div className="ofc">
      <header className="ofc-title">
        <strong>{snap.office.workspace.name || 'Your studio'}</strong>
        {snap.office.workspace.name && <span>Your studio</span>}
      </header>
      <svg ref={svg} className="ofc-svg" viewBox={vb} preserveAspectRatio="xMidYMid meet" onWheel={onWheel} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}>
        <defs>
          <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9" /></filter>
          <filter id="slab-shadow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="28" /></filter>
        </defs>
        {/* a floating floor slab with a soft shadow beneath */}
        <ellipse cx={(lx + rx) / 2} cy={by - (by - iso(0, 0)[1]) * 0.35} rx={(rx - lx) * 0.5} ry={(by - iso(0, 0)[1]) * 0.42} fill={C.shadow} filter="url(#slab-shadow)" />
        <polygon points={pts([[0, F, 0], [F, F, 0], [F, F, -SLAB], [0, F, -SLAB]])} fill={C.sideL} />
        <polygon points={pts([[F, 0, 0], [F, F, 0], [F, F, -SLAB], [F, 0, -SLAB]])} fill={C.sideR} />
        <IsoTile x={0} y={0} w={F} d={F} fill={C.floor} />
        {grid}
        <polyline points={pts([[0, F, 0], [F, F, 0], [F, 0, 0]])} fill="none" stroke={theme === 'dark' ? 'rgba(200,190,255,0.25)' : 'rgba(255,255,255,0.55)'} strokeWidth={1.2} />
        {/* department platforms and floor plates */}
        {pods.map((p) => {
          const c = deptColor(p.dept);
          return (
            <g key={`carpet-${p.dept}-${p.x}-${p.y}`}>
              <IsoBox x={p.x} y={p.y} w={POD_W} d={p.d} h={5} color={tint(c, C.tint * 0.7, C.base)} topColor={tint(c, C.tint + 0.12, C.base)} stroke="rgba(40,30,90,0.08)" />
              <OnFloor x={p.x + 0.35} y={p.y + p.d - 0.55} z={5}>
                <rect x={0} y={-10} width={Math.max(80, p.label.length * 6.6 + 30)} height={17} rx={4} fill={theme === 'dark' ? tint(c, 0.7, '#1a1930') : tint(c, 0.82)} stroke={tint(c, 0.4, C.base)} strokeWidth={0.8} />
                <rect x={7} y={-5} width={7} height={7} rx={2} fill={c} />
                <text x={20} y={2.6} fontSize={9.5} fontWeight={700} letterSpacing={0.8} fill={theme === 'dark' ? '#d9d6f5' : '#3a3753'}>{p.label.toUpperCase()}</text>
              </OnFloor>
            </g>
          );
        })}
        <IsoBox x={o.x} y={o.y} w={o.s} d={o.s} h={3} color={tint('#7c74e6', C.tint + 0.1, C.base)} topColor={tint('#7c74e6', C.tint + 0.25, C.base)} stroke="rgba(40,30,90,0.08)" />
        {items.map((it) => it.node)}
        {envelopes.map((e) => (
          <Envelope key={e.id} from={[mgrSeat[0], mgrSeat[1] - 50]} to={e.to} color={e.color} onDone={() => setEnvelopes((l) => l.filter((x) => x.id !== e.id))} />
        ))}
        {/* a status card floating over each department */}
        {pods.map((p) => {
          const [tx, ty] = iso(p.x, p.y);
          const lead = p.members.find((w) => act.get(w.id) && act.get(w.id)!.state !== 'waiting') ?? p.members.find((w) => act.get(w.id)) ?? p.members[0];
          const count = p.members.reduce((n, w) => n + (forYou.get(w.id) ?? 0), 0);
          return (
            <foreignObject key={`card-${p.dept}-${p.x}-${p.y}`} x={tx - 160} y={ty - 158} width={320} height={146} style={{ overflow: 'visible' }}>
              <div className="pod-anchor"><PodCard label={p.label} color={deptColor(p.dept)} size={p.members.length} forYou={count} lead={lead}
                pose={lead ? poseOf(lead, act.get(lead.id)) : 'idle'} activity={lead ? act.get(lead.id) : undefined}
                title={lead ? snap.profiles[lead.id]?.title || ROLE_BY_ID[lead.role]?.title || '' : ''}
                line={lead && act.get(lead.id) ? props.lastLine(lead.id) || act.get(lead.id)!.title : ''}
                onOpen={() => lead && props.onSelect(lead.id)} /></div>
            </foreignObject>
          );
        })}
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

/** The floating card over a department: who leads it right now, what they are doing, and what waits on you. */
function PodCard(props: {
  label: string; color: string; size: number; forYou: number; lead: Worker | undefined; pose: Pose; activity: AgentActivity | undefined; title: string; line: string; onOpen: () => void;
}) {
  const { lead, pose } = props;
  const state = pose === 'working' ? 'Working' : pose === 'waiting' ? 'Needs you' : pose === 'paused' ? 'Paused' : 'Free';
  return (
    <div className={`pod-card pod-${pose}`} style={{ ['--dept' as string]: props.color }} onPointerDown={(e) => e.stopPropagation()} onClick={props.onOpen} role="button" tabIndex={-1}>
      <div className="pod-card-top">
        <span className="pod-chip"><i />{props.label}</span>
        <span className="pod-size">{props.size}</span>
        {props.forYou > 0 && <span className="pod-for">{props.forYou} for you</span>}
      </div>
      {lead ? (
        <div className="pod-card-body">
          <div className="pod-who">
            <span className="av-dot" style={{ ['--role' as string]: ROLE_COLOR[lead.role] ?? props.color }}>{lead.name.slice(0, 1)}</span>
            <strong>{lead.name}</strong>
            <span className={`pod-state ps-${pose}`}>{pose === 'working' && <b />}{state}</span>
          </div>
          <em>{props.title}</em>
          <p>{props.line || (pose === 'paused' ? 'Paused for now' : 'Free for the next thing')}</p>
          <div className={`pod-bar ${pose === 'working' ? 'on' : ''}`}><i /></div>
        </div>
      ) : <div className="pod-card-body"><p>No one here yet</p></div>}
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
