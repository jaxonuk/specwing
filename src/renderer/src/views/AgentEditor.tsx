import { useEffect, useState } from 'react';
import type { AgentProfile, McpServer, RoleId, Skill, Snapshot, Worker } from '../../../shared/api';
import { ACCESS_PRESETS, PERMISSIONS } from '../../../shared/api';
import { DEPARTMENTS, ROLE_BY_ID, ROLE_DEFS } from '../../../shared/roles';
import { api, Button, Chip, Icon, ROLE_COLOR, cleanError, skillLabel } from '../ui';
import { HAIRS, HAIR_STYLES, PixelAgent, SKINS, defaultProfile } from './pixel';


export function newAgent(snap: Snapshot): Worker {
  const conn = snap.connections.find((c) => c.id === snap.defaultConnection) ?? snap.connections.find((c) => c.kind !== 'fixture' && !snap.disabledAgents.includes(c.kind) && (c.probeState === 'verified_live' || c.probeState === 'installed')) ?? snap.connections[0];
  return {
    id: '', name: '', role: 'developer', instructions: '', connectionId: conn?.id ?? 'conn_fixture', model: null, active: true, archived: false,
    operations: ACCESS_PRESETS.find((p) => p.id === 'maintainer')!.ops, projectScope: null, version: 0,
  };
}

/** Hire a new agent or edit one: identity, pipeline role, connection, permissions, look and loadout. */
export function AgentEditor(props: { snap: Snapshot; worker: Worker; onClose: () => void; onSaved: () => void }) {
  const { snap } = props;
  const isNew = !props.worker.id;
  const [w, setW] = useState<Worker>(props.worker);
  const [profile, setProfile] = useState<AgentProfile>(snap.profiles[props.worker.id] ?? defaultProfile(props.worker.id || `${Date.now()}`));
  const [loadout, setLoadout] = useState(snap.loadouts[props.worker.id] ?? { skills: [], mcp: [] });
  const [skills, setSkills] = useState<Skill[]>([]);
  const [mcp, setMcp] = useState<McpServer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    void api.listSkills().then(setSkills);
    void api.listMcp().then((m) => setMcp(m.filter((x) => x.enabled)));
    const t = setInterval(() => setFrame((f) => 1 - f), 320);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      clearInterval(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [props]);

  const preset = ACCESS_PRESETS.find((p) => p.ops.length === w.operations.length && p.ops.every((o) => w.operations.includes(o)))?.id ?? 'custom';
  const prevConn = props.worker.connectionId;
  const switching = !isNew && w.connectionId !== prevConn && snap.connections.find((c) => c.id === w.connectionId)?.kind !== snap.connections.find((c) => c.id === prevConn)?.kind;
  const [confirmSwitch, setConfirmSwitch] = useState(false);
  const toggleOp = (op: string) => setW({ ...w, operations: w.operations.includes(op) ? w.operations.filter((x) => x !== op) : [...w.operations, op] });

  const save = async () => {
    if (!w.name.trim()) return setError('Give the agent a name.');
    setBusy(true);
    setError(null);
    try {
      const saved = await api.saveWorker({ ...w, name: w.name.trim() });
      await api.setProfile(saved.id, profile);
      await api.setLoadout(saved.id, loadout);
      props.onSaved();
    } catch (e) {
      setError(cleanError(e));
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal agent-editor">
        <header><h2>{isNew ? 'Hire an agent' : `Edit ${props.worker.name}`}</h2><button className="icon-btn" onClick={props.onClose} aria-label="Close"><Icon name="x" /></button></header>
        <div className="ae-grid">
          <div className="ae-look" style={{ ['--role' as any]: ROLE_COLOR[w.role] }}>
            <div className="ae-stage"><PixelAgent profile={profile} shirt={ROLE_COLOR[w.role] ?? '#4C6FFF'} pose="type" frame={frame} scale={6} /></div>
            <span className="px-tag static">{(profile.title || w.name || 'NEW_AGENT').toUpperCase().replace(/\s+/g, '_').slice(0, 18)}</span>
            <div className="ae-swatches" aria-label="Skin">{SKINS.map((c, i) => <button key={c} className={profile.skin === i ? 'on' : ''} style={{ background: c }} onClick={() => setProfile({ ...profile, skin: i })} aria-label={`Skin ${i + 1}`} />)}</div>
            <div className="ae-swatches" aria-label="Hair">{HAIRS.map((c, i) => <button key={c} className={profile.hair === i ? 'on' : ''} style={{ background: c }} onClick={() => setProfile({ ...profile, hair: i })} aria-label={`Hair ${i + 1}`} />)}</div>
            <div className="seg">{HAIR_STYLES.map((s, i) => <button key={s} type="button" className={profile.hairStyle === i ? 'active' : ''} onClick={() => setProfile({ ...profile, hairStyle: i })}>{s}</button>)}</div>
          </div>
          <div className="ae-form">
            <div className="row2">
              <label className="field"><span>Name</span><input autoFocus value={w.name} onChange={(e) => setW({ ...w, name: e.target.value })} placeholder="e.g. Mai" /></label>
              <label className="field"><span>Job title <em>shown in the office</em></span><input value={profile.title} onChange={(e) => setProfile({ ...profile, title: e.target.value })} placeholder="e.g. Frontend dev" /></label>
            </div>
            <div className="row2">
              <label className="field"><span>Role <em>{ROLE_BY_ID[w.role]?.pipeline ? 'ticket pipeline' : 'studio · direct jobs'}</em></span>
                <select value={w.role} onChange={(e) => {
                  const role = e.target.value as RoleId;
                  const def = ROLE_BY_ID[role];
                  setW({ ...w, role, operations: isNew ? [...def.operations] : w.operations, instructions: isNew && (!w.instructions || ROLE_DEFS.some((r) => r.instructions === w.instructions)) ? def.instructions : w.instructions });
                  if (isNew) {
                    setLoadout({ skills: def.skills.filter((x) => skills.some((s) => s.id === x)), mcp: def.mcp.filter((x) => mcp.some((m) => m.id === x)) });
                    if (!profile.title || ROLE_DEFS.some((r) => r.title === profile.title)) setProfile({ ...profile, title: def.title });
                  }
                }}>
                  {DEPARTMENTS.map((d) => (
                    <optgroup key={d.id} label={d.label}>
                      {ROLE_DEFS.filter((r) => r.department === d.id).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                    </optgroup>
                  ))}
                </select>
                <em className="muted small">{ROLE_BY_ID[w.role]?.blurb}</em>
              </label>
              <label className="field"><span>Connection</span>
                <select value={w.connectionId} onChange={(e) => setW({ ...w, connectionId: e.target.value })}>{snap.connections.filter((c) => !snap.disabledAgents.includes(c.kind) || c.id === w.connectionId).map((c) => <option key={c.id} value={c.id}>{c.kind === 'fixture' ? 'Demo (simulated)' : c.label}</option>)}</select>
              </label>
            </div>
            {switching && <label className="check banner banner-warn"><input type="checkbox" checked={confirmSwitch} onChange={(e) => setConfirmSwitch(e.target.checked)} /> A different vendor will receive this agent's ticket and repository context.</label>}
            <div className="row2">
              <label className="field"><span>Model <em>optional</em></span><input value={w.model ?? ''} onChange={(e) => setW({ ...w, model: e.target.value || null })} placeholder="Provider default" /></label>
              <label className="field"><span>Works on</span>
                <select value={w.projectScope?.[0] ?? ''} onChange={(e) => setW({ ...w, projectScope: e.target.value ? [e.target.value] : null })}>
                  <option value="">All repositories</option>
                  {snap.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            </div>

            <fieldset className="field">
              <legend>Permissions</legend>
              <div className="seg preset-seg">
                {ACCESS_PRESETS.map((p) => <button key={p.id} type="button" className={preset === p.id ? 'active' : ''} onClick={() => setW({ ...w, operations: p.ops })}>{p.label}</button>)}
                <button type="button" className={preset === 'custom' ? 'active' : ''} disabled>Custom</button>
              </div>
              <div className="perm-grid">
                {PERMISSIONS.map((p) => (
                  <label key={p.id} className={`perm-opt ${w.operations.includes(p.id) ? 'on' : ''}`}>
                    <input type="checkbox" checked={w.operations.includes(p.id)} onChange={() => toggleOp(p.id)} />
                    <span><strong>{p.label}</strong><em>{p.detail}</em></span>
                  </label>
                ))}
              </div>
            </fieldset>

            <label className="field"><span>Instructions</span><textarea rows={3} value={w.instructions} onChange={(e) => setW({ ...w, instructions: e.target.value })} placeholder="e.g. Frontend specialist. Prefer accessible native controls and small diffs." /></label>

            <fieldset className="field">
              <legend>Loadout <em>given on every run</em></legend>
              <div className="chips">
                {skills.map((s) => <Chip key={s.id} icon="sparkle" on={loadout.skills.includes(s.id)} onClick={() => setLoadout({ ...loadout, skills: loadout.skills.includes(s.id) ? loadout.skills.filter((x) => x !== s.id) : [...loadout.skills, s.id] })}>{skillLabel(s)}</Chip>)}
                {mcp.map((m) => <Chip key={m.id} icon="plug" disabled={!w.operations.includes('mcp')} on={loadout.mcp.includes(m.id)} onClick={() => setLoadout({ ...loadout, mcp: loadout.mcp.includes(m.id) ? loadout.mcp.filter((x) => x !== m.id) : [...loadout.mcp, m.id] })}>{m.label}</Chip>)}
                {!skills.length && !mcp.length && <span className="muted small">Install skills or switch on MCP servers on the Skills & MCP page.</span>}
              </div>
            </fieldset>
          </div>
        </div>
        {error && <div className="banner banner-warn" role="alert"><Icon name="warn" size={14} /> <span>{error}</span></div>}
        <footer>
          <span className="muted small">Permissions are enforced by Specwing: blocked tools are removed from the CLI and unpermitted deletions are restored.</span>
          {!isNew && <Button kind="ghost" onClick={async () => { await api.saveWorker({ ...props.worker, archived: true }); props.onSaved(); }}>Let go</Button>}
          <Button onClick={props.onClose}>Cancel</Button>
          <Button kind="primary" icon={isNew ? 'plus' : 'check'} disabled={busy || (switching && !confirmSwitch)} onClick={() => void save()}>{isNew ? 'Hire' : 'Save'}</Button>
        </footer>
      </div>
    </div>
  );
}
