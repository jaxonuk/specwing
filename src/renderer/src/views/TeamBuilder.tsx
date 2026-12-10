import { useEffect, useMemo, useState } from 'react';
import type { RoleId, Snapshot } from '../../../shared/api';
import { DEPARTMENTS, ROLE_DEFS, SQUADS } from '../../../shared/roles';
import { api, Button, Icon, cleanError } from '../ui';

/** Pick roles (with counts) or start from a template, choose the account they work under, hire. */
export function TeamBuilder(props: { snap: Snapshot; onHired: (n: number) => void; onError: (m: string) => void; initialSquad?: string | null; hideHeader?: boolean }) {
  const { snap } = props;
  const [counts, setCounts] = useState<Partial<Record<RoleId, number>>>(() => fromSquad(props.initialSquad ?? null));
  const [busy, setBusy] = useState(false);
  const usable = snap.connections.filter((c) => !snap.disabledAgents.includes(c.kind));
  const ready = usable.filter((c) => c.kind !== 'fixture' && (c.probeState === 'verified_live' || c.probeState === 'installed'));
  const [conn, setConn] = useState<string>(snap.defaultConnection ?? ready[0]?.id ?? 'conn_fixture');
  useEffect(() => {
    if (conn === 'conn_fixture' && ready[0]) setConn(ready[0].id);
  }, [ready.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const onTeam = useMemo(() => {
    const m = new Map<string, number>();
    for (const w of snap.workers) if (!w.archived) m.set(w.role, (m.get(w.role) ?? 0) + 1);
    return m;
  }, [snap.workers]);
  const total = Object.values(counts).reduce<number>((a, b) => a + (b ?? 0), 0);
  const bump = (r: RoleId, d: number) => setCounts((c) => ({ ...c, [r]: Math.max(0, Math.min(5, (c[r] ?? 0) + d)) }));
  const activeSquad = SQUADS.find((s) => sameCounts(fromSquad(s.id), counts))?.id ?? null;

  const hire = async () => {
    const roles = ROLE_DEFS.flatMap((r) => Array.from({ length: counts[r.id] ?? 0 }, () => r.id));
    if (!roles.length) return;
    setBusy(true);
    try {
      const hired = await api.hireRoles(roles, conn);
      setCounts({});
      props.onHired(hired.length);
    } catch (e) {
      props.onError(cleanError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tb">
      {!props.hideHeader && <p className="muted small">Start from a template or pick roles yourself. Each agent gets its role's instructions, permissions and skills; you can change any of it later.</p>}
      <div className="tb-templates">
        {SQUADS.map((s) => (
          <button key={s.id} type="button" className={`tb-template ${activeSquad === s.id ? 'on' : ''}`} onClick={() => setCounts(fromSquad(s.id))} title={s.blurb}>
            <strong>{s.label}</strong>
            <span className="tb-dots">{s.roles.map((r, i) => <i key={`${r}${i}`} style={{ background: ROLE_DEFS.find((x) => x.id === r)!.color }} />)}</span>
            <em>{s.blurb}</em>
          </button>
        ))}
      </div>
      <div className="tb-depts">
        {DEPARTMENTS.map((d) => (
          <div key={d.id} className="tb-dept">
            <div className="tb-dept-head"><strong>{d.label}</strong> <span className="muted small">{d.blurb}</span></div>
            {ROLE_DEFS.filter((r) => r.department === d.id).map((r) => {
              const n = counts[r.id] ?? 0;
              return (
                <div key={r.id} className={`tb-role ${n ? 'on' : ''}`} style={{ ['--role' as any]: r.color }}>
                  <span className="tb-swatch" />
                  <span className="grow">
                    <strong>{r.label}</strong>{onTeam.get(r.id) ? <span className="muted small"> · {onTeam.get(r.id)} on team</span> : null}
                    <em>{r.blurb}</em>
                  </span>
                  <span className="tb-count">
                    <button type="button" onClick={() => bump(r.id, -1)} disabled={!n} aria-label={`One less ${r.label}`}>−</button>
                    <b>{n}</b>
                    <button type="button" onClick={() => bump(r.id, 1)} aria-label={`One more ${r.label}`}>+</button>
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="tb-foot">
        <label className="field inline">
          <span>Works under</span>
          <select value={conn} onChange={(e) => setConn(e.target.value)}>
            {usable.map((c) => <option key={c.id} value={c.id}>{c.kind === 'fixture' ? 'Demo (simulated, no account)' : `${c.label}${c.id === snap.defaultConnection ? ' (default)' : ''}`}</option>)}
          </select>
        </label>
        {conn === 'conn_fixture' && <span className="muted small"><Icon name="warn" size={12} /> Demo agents only simulate work. Connect an AI account to make them real.</span>}
        <span className="grow" />
        <Button kind="primary" icon="plus" disabled={!total || busy} onClick={() => void hire()}>{busy ? 'Hiring…' : total ? `Hire ${total} agent${total > 1 ? 's' : ''}` : 'Pick roles to hire'}</Button>
      </div>
    </div>
  );
}

function fromSquad(id: string | null): Partial<Record<RoleId, number>> {
  const s = SQUADS.find((x) => x.id === id);
  const out: Partial<Record<RoleId, number>> = {};
  for (const r of s?.roles ?? []) out[r] = (out[r] ?? 0) + 1;
  return out;
}

function sameCounts(a: Partial<Record<RoleId, number>>, b: Partial<Record<RoleId, number>>) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<RoleId>;
  return [...keys].every((k) => (a[k] ?? 0) === (b[k] ?? 0)) && Object.values(a).some(Boolean);
}

export function TeamBuilderModal(props: { snap: Snapshot; onClose: () => void; onHired: (n: number) => void; onError: (m: string) => void; initialSquad?: string | null }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [props]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal tb-modal">
        <header><h2><Icon name="team" size={16} /> Build your team</h2><button className="icon-btn" onClick={props.onClose} aria-label="Close"><Icon name="x" /></button></header>
        <TeamBuilder snap={props.snap} onHired={props.onHired} onError={props.onError} initialSquad={props.initialSquad} />
      </div>
    </div>
  );
}
