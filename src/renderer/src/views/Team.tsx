import { useEffect, useState } from 'react';
import type { Snapshot, Worker } from '../../../shared/api';
import { api, Button, Icon, ROLE_COLOR, ROLE_LABEL, initials } from '../ui';
import { AccountsPanel } from './Accounts';
import { TeamBuilderModal } from './TeamBuilder';


export function TeamView({ snap, onChange, onError, onLoadout, onEdit, onHire }: { snap: Snapshot; onChange: () => Promise<void>; onError: (m: string) => void; onLoadout: (workerId: string) => void; onEdit: (w: Worker) => void; onHire: () => void }) {
  const [showArchived, setShowArchived] = useState(false);
  const [defaults, setDefaults] = useState<Record<string, string>>({});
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

  const [builder, setBuilder] = useState(false);

  return (
    <div className="team">
      <header className="page-head">
        <div>
          <h1>Agents</h1>
          <p className="muted">Your workspace: product, engineering, quality, creative studio, content and platform agents. Each has a role, instructions, an account to work under and a loadout of skills and MCP servers.</p>
        </div>
        <div className="row-actions">
          <Button icon="plus" onClick={onHire}>Hire one agent</Button>
          <Button kind="primary" icon="team" onClick={() => setBuilder(true)}>Build a team</Button>
        </div>
      </header>

      <AccountsPanel snap={snap} onChange={onChange} onError={onError} />

      <div className="section-row">
        <h2 className="section-title">Your team · {snap.workers.filter((w) => !w.archived).length}</h2>
        {!workers.length && <span className="muted small">No agents yet — build a team to get started.</span>}
      </div>
      <table className="grid workers">
        <thead><tr><th>Name</th><th>Role</th><th>Connection</th><th>Model</th><th>Permissions</th><th>Loadout</th><th>Default for role</th><th>Status</th><th /></tr></thead>
        <tbody>
          {workers.map((w) => (
            <tr key={w.id} className={w.archived ? 'old' : ''}>
              <td><span className="who"><span className={`ac-avatar xs ${snap.activity.some((a) => a.workerId === w.id) ? 'busy' : ''}`} style={{ ['--role' as any]: ROLE_COLOR[w.role] }}>{initials(w.name)}</span><strong>{w.name}</strong> <span className="muted small">v{w.version}</span></span></td>
              <td>{ROLE_LABEL[w.role] ?? w.role}</td>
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

      {builder && <TeamBuilderModal snap={snap} onClose={() => setBuilder(false)} onError={onError} onHired={() => { setBuilder(false); void onChange(); }} />}
    </div>
  );
}
