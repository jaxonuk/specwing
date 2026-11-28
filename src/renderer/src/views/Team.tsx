import { useEffect, useState } from 'react';
import type { Snapshot, Worker, ProviderConnection, RoleId } from '../../../shared/api';
import { api, Button, Icon, ROLE_COLOR, initials } from '../ui';

const ROLES: [RoleId, string][] = [
  ['analyst', 'Analyst'], ['project_manager', 'Project Manager'], ['developer', 'Developer'], ['qa', 'QA Engineer'], ['reviewer', 'Code Reviewer'], ['reporter', 'Delivery Reporter'],
];

const PROBE_TEXT: Record<string, string> = {
  installed: 'Installed', authentication_required: 'Authentication required', verified_live: 'Verified by live call', rate_limited: 'Rate limited',
  unverified: 'Unverified in this environment', not_installed: 'Not installed',
};

export function TeamView({ snap, onChange, onError, onLoadout, onEdit, onHire }: { snap: Snapshot; onChange: () => Promise<void>; onError: (m: string) => void; onLoadout: (workerId: string) => void; onEdit: (w: Worker) => void; onHire: () => void }) {
  const [showArchived, setShowArchived] = useState(false);
  const [defaults, setDefaults] = useState<Record<string, string>>({});
  const [probing, setProbing] = useState<string | null>(null);
  useEffect(() => {
    void api.getDefaultTeam().then(setDefaults);
  }, []);
  const conn = (id: string) => snap.connections.find((c) => c.id === id);
  const workers = snap.workers.filter((w) => showArchived || !w.archived);

  const save = async (w: Worker) => {
    try {
      await api.saveWorker(w);
      await onChange();
    } catch (e) {
      onError((e as Error).message);
    }
  };

  const probe = async (c: ProviderConnection, live: boolean) => {
    if (live && c.kind !== 'fixture' && !confirm(`A live call sends one short prompt ("Reply with the single word: ready") to ${c.label} using your existing sign-in. Continue?`)) return;
    setProbing(c.id);
    try {
      await api.probeConnection(c.id, live);
      await onChange();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setProbing(null);
    }
  };

  return (
    <div className="team">
      <header className="page-head">
        <div>
          <h1>Agents</h1>
          <p className="muted">Named agents with a role, instructions, a provider connection and a loadout of skills and MCP servers. One valid connection can power every role.</p>
        </div>
        <Button kind="primary" icon="plus" onClick={onHire}>Hire agent</Button>
      </header>

      <h2 className="section-title">Workers</h2>
      <table className="grid workers">
        <thead><tr><th>Name</th><th>Role</th><th>Connection</th><th>Model</th><th>Permissions</th><th>Loadout</th><th>Default for role</th><th>Status</th><th /></tr></thead>
        <tbody>
          {workers.map((w) => (
            <tr key={w.id} className={w.archived ? 'old' : ''}>
              <td><span className="who"><span className={`ac-avatar xs ${snap.activity.some((a) => a.workerId === w.id) ? 'busy' : ''}`} style={{ ['--role' as any]: ROLE_COLOR[w.role] }}>{initials(w.name)}</span><strong>{w.name}</strong> <span className="muted small">v{w.version}</span></span></td>
              <td>{ROLES.find((r) => r[0] === w.role)?.[1]}</td>
              <td>{conn(w.connectionId)?.label ?? <span className="warn-text">missing</span>}</td>
              <td>{w.model ?? <span className="muted">provider default</span>}</td>
              <td><button className="link small" onClick={() => onEdit(w)} title={w.operations.join(', ')}>{w.operations.length} of 9</button></td>
              <td>
                <button className="link small" onClick={() => onLoadout(w.id)}>
                  <Icon name="sparkle" size={11} /> {snap.loadouts[w.id]?.skills.length ?? 0} · <Icon name="plug" size={11} /> {snap.loadouts[w.id]?.mcp.length ?? 0}
                </button>
              </td>
              <td>
                <input type="radio" name={`def-${w.role}`} checked={defaults[w.role] === w.id || (!defaults[w.role] && w.id === `wrk_default_${w.role}`)}
                  onChange={async () => { const next = { ...defaults, [w.role]: w.id }; setDefaults(next); await api.setDefaultTeam(next); }} aria-label={`Default ${w.role}`} />
              </td>
              <td>{w.archived ? 'Archived' : w.active ? 'Active' : 'Paused'}</td>
              <td className="row-actions">
                <button className="link" onClick={() => onEdit(w)}>Edit</button>
                <button className="link" onClick={() => onEdit({ ...w, id: '', name: `${w.name} (copy)`, version: 0 })}>Clone</button>
                <button className="link" onClick={() => void save({ ...w, active: !w.active })}>{w.active ? 'Pause' : 'Resume'}</button>
                <button className="link" onClick={() => void save({ ...w, archived: !w.archived })}>{w.archived ? 'Restore' : 'Archive'}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <label className="check small"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived workers</label>

      <h2 className="section-title">Provider connections</h2>
      <p className="muted small">Specwing runs the vendor's own CLI with an argument vector and never stores your sign-in. Authenticate with each vendor's own flow in a terminal. Switching a role to another vendor means that vendor receives the selected context.</p>
      <div className="conns">
        {snap.connections.map((c) => (
          <div key={c.id} className="conn">
            <div className="conn-head">
              <strong>{c.label}</strong>
              <span className={`probe probe-${c.kind === 'fixture' ? 'fixture' : c.probeState}`}>{c.kind === 'fixture' ? 'Bundled · simulated' : PROBE_TEXT[c.probeState] ?? c.probeState}</span>
            </div>
            <div className="muted small">Host: {c.host}{c.version ? ` · ${c.version}` : ''}{c.executable ? ` · ${c.executable}` : ''}</div>
            <p className="small">{c.probeDetail}</p>
            {c.kind === 'fixture' && <p className="small sim">Output from this connection is simulated. Git, checks and staging it triggers are real.</p>}
            <div className="conn-actions">
              {c.kind !== 'fixture' && <Button small onClick={() => void api.chooseExecutable(c.id).then(onChange)}>Choose executable…</Button>}
              <Button small disabled={probing === c.id} onClick={() => void probe(c, false)}>{probing === c.id ? 'Checking…' : 'Check install'}</Button>
              {c.kind !== 'fixture' && <Button small kind="primary" disabled={probing === c.id} onClick={() => void probe(c, true)}>Verify with live call</Button>}
              <label className="field inline small">
                <span>Concurrent runs</span>
                <input type="number" min={1} max={8} value={c.concurrency} onChange={(e) => void api.saveConnection({ ...c, concurrency: Number(e.target.value) }).then(onChange)} />
              </label>
            </div>
          </div>
        ))}
      </div>


    </div>
  );
}
