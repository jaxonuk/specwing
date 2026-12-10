// Hiring a team member in four steps: who, the job, their role and access, then finalize.
import { useMemo, useState } from 'react';
import type { AgentProfile, Snapshot } from '../../../shared/api';
import { ACCESS_PRESETS } from '../../../shared/api';
import { DEPARTMENTS, ROLE_DEFS, ROLE_BY_ID, type DepartmentId, type RoleId } from '../../../shared/roles';
import { api, Icon, cleanError } from '../ui';
import { HAIRS, SKINS } from '../views/pixel';
import { applyCatalog, newCustomId } from '../../../shared/office';
import { Portrait } from './MemberPanel';

const STEPS = ['Who', 'Job', 'Role', 'Finalize'] as const;

export function HireWizard({ snap, dept, onClose, onHired, onError }: { snap: Snapshot; dept?: DepartmentId; onClose: () => void; onHired: (workerId: string) => void; onError: (m: string) => void }) {
  const [step, setStep] = useState(0);
  const [d, setD] = useState<DepartmentId>(dept && dept !== 'office' ? dept : 'creative');
  const [role, setRole] = useState<RoleId | null>(null);
  const [custom, setCustom] = useState(false); // a brand-new role, defined here
  const [roleName, setRoleName] = useState('');
  const [keywords, setKeywords] = useState('');
  const taken = new Set(snap.workers.filter((w) => !w.archived).map((w) => w.name));
  const [title, setTitle] = useState('');
  const [job, setJob] = useState('');
  const [ops, setOps] = useState<string[]>([]);
  const deptDef = DEPARTMENTS.find((x) => x.id === d);
  const def = custom
    ? { id: 'new', label: roleName || 'New role', title: title || roleName || 'New role', department: d, color: deptDef?.color ?? '#94a3b8', pipeline: false, instructions: job, operations: ops, skills: [] as string[], mcp: [] as string[], names: [] as string[], blurb: '' }
    : role ? ROLE_BY_ID[role] : null;
  const manager = snap.workers.find((w) => w.id === snap.office.managerId);
  const [conn, setConn] = useState(manager?.connectionId ?? snap.defaultConnection ?? 'conn_fixture');
  const [name, setName] = useState('');
  const [prof, setProf] = useState<AgentProfile>({ title: '', skin: Math.floor(Math.random() * 6), hair: Math.floor(Math.random() * 8), hairStyle: Math.floor(Math.random() * 4) });
  const [busy, setBusy] = useState(false);

  const pick = (r: RoleId) => {
    const x = ROLE_BY_ID[r];
    setRole(r);
    setTitle(x.title);
    setJob(x.instructions);
    setOps([...x.operations]);
    setName(x.names.find((n) => !taken.has(n)) ?? `${x.title} ${snap.workers.filter((w) => w.role === r).length + 1}`);
    setCustom(false);
    setStep(1);
  };
  const pickCustom = () => {
    setRole(null);
    setCustom(true);
    setRoleName('');
    setTitle('');
    setJob('');
    setKeywords('');
    setOps(['read', 'write', 'run_commands', 'network', 'mcp']);
    setName('');
    setStep(1);
  };
  const roles = useMemo(() => ROLE_DEFS.filter((r) => r.department === d && r.id !== 'manager' && !r.hidden), [d]);
  const canNext = step === 0 ? !!role || custom : step === 1 ? (custom ? !!roleName.trim() : !!title.trim()) && !!job.trim() : step === 2 ? ops.includes('read') : !!name.trim();

  const hire = async () => {
    if (!role && !custom) return;
    setBusy(true);
    try {
      let rid = role;
      if (custom) {
        rid = newCustomId('role', roleName, ROLE_DEFS.map((r) => r.id));
        const cat = snap.office.catalog;
        const next = await api.setCatalog({
          ...cat,
          roles: [...cat.roles, { id: rid, label: roleName.trim(), title: title.trim() || roleName.trim(), department: d, color: deptDef?.color ?? '#94a3b8', instructions: job.trim(), operations: ops, blurb: job.trim().split(/[.\n]/)[0]!.slice(0, 120), keywords: keywords.split(',').map((k) => k.trim()).filter(Boolean) }],
        });
        applyCatalog(next);
      }
      const [w] = await api.hireRoles([rid!], conn);
      if (!w) throw new Error('Hiring failed.');
      await api.saveWorker({ ...w, name: name.trim(), instructions: job.trim(), operations: ops });
      await api.setProfile(w.id, { ...prof, title: title.trim() || roleName.trim() });
      onHired(w.id);
    } catch (e) {
      onError(cleanError(e));
      setBusy(false);
    }
  };

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal hire" role="dialog" aria-label="Hire a team member">
        <header className="hire-head">
          <h2>Hire a team member</h2>
          <ol className="wiz-steps">
            {STEPS.map((s, i) => <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''}><button disabled={i > step} onClick={() => setStep(i)}><span>{i + 1}</span>{s}</button></li>)}
          </ol>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={15} /></button>
        </header>
        <div className="hire-body">
          {step === 0 && (
            <div className="hire-who">
              <nav className="dept-tabs">
                {DEPARTMENTS.filter((x) => x.id !== 'office' && !x.hidden).map((x) => (
                  <button key={x.id} className={d === x.id ? 'on' : ''} onClick={() => setD(x.id)} style={{ ['--dept' as any]: x.color }}>
                    <i /> <span><strong>{x.label}</strong><em>{x.blurb}</em></span>
                  </button>
                ))}
              </nav>
              <div className="role-cards">
                {roles.map((r) => (
                  <button key={r.id} className={`role-card ${role === r.id ? 'on' : ''}`} onClick={() => pick(r.id)} style={{ ['--role' as any]: r.color }}>
                    <Portrait profile={{ title: '', skin: r.id.length % 6, hair: r.id.charCodeAt(0) % 8, hairStyle: r.id.length % 3 }} shirt={r.color} size={52} />
                    <span><strong>{r.label}</strong><em>{r.blurb}</em>{r.pipeline && <small>Also takes part in the ticket-to-pull-request pipeline.</small>}</span>
                  </button>
                ))}
                <button className={`role-card new ${custom ? 'on' : ''}`} onClick={pickCustom} style={{ ['--role' as any]: deptDef?.color }}>
                  <span className="role-plus"><Icon name="plus" size={18} /></span>
                  <span><strong>Something else</strong><em>Describe a role that fits your work: a barista trainer, a TikTok editor, a legal reader…</em></span>
                </button>
              </div>
            </div>
          )}
          {step === 1 && def && (
            <div className="form narrow">
              {custom && (
                <>
                  <label>Role name<input value={roleName} autoFocus maxLength={60} placeholder="e.g. Menu photographer" onChange={(e) => setRoleName(e.target.value)} /></label>
                  <label>Words that send work their way <span className="opt">Optional, comma separated</span><input value={keywords} placeholder="menu, new dish, food photo" onChange={(e) => setKeywords(e.target.value)} /></label>
                </>
              )}
              <label>Job title<input value={title} maxLength={40} placeholder={custom ? roleName : undefined} onChange={(e) => setTitle(e.target.value)} /></label>
              <label>What they do
                <textarea rows={8} value={job} maxLength={8000} onChange={(e) => setJob(e.target.value)} />
              </label>
              <p className="muted small">This is the brief {name || 'they'} read before every job. Write it like you would for a new colleague: what good work looks like and where to put it.</p>
            </div>
          )}
          {step === 2 && def && (
            <div className="form narrow">
              <fieldset>
                <legend>Access</legend>
                <div className="presets">
                  {ACCESS_PRESETS.map((p) => (
                    <button key={p.id} className={`preset ${p.ops.length === ops.length && p.ops.every((o) => ops.includes(o)) ? 'on' : ''}`} onClick={() => setOps([...p.ops])}>
                      <strong>{p.label}</strong><em>{p.ops.length} permissions</em>
                    </button>
                  ))}
                </div>
                <p className="muted small">{ops.includes('write') ? 'Works on their own copy of the folder. You review before anything is kept.' : 'Can read and report, but not change files.'}</p>
              </fieldset>
              <label>Runs on
                <select value={conn} onChange={(e) => setConn(e.target.value)}>
                  {snap.connections.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </label>
              {def.skills.length > 0 && <p className="muted small">Gets these skills when installed: {def.skills.join(', ')}.</p>}
            </div>
          )}
          {step === 3 && def && (
            <div className="finalize">
              <div className="final-card" style={{ ['--role' as any]: def.color }}>
                <Portrait profile={prof} shirt={def.color} size={110} />
                <strong>{name || '…'}</strong>
                <em>{title} · {DEPARTMENTS.find((x) => x.id === def.department)?.label}</em>
              </div>
              <div className="form">
                <label>Name<input value={name} maxLength={40} autoFocus onChange={(e) => setName(e.target.value)} /></label>
                <fieldset className="looks">
                  <legend>Look</legend>
                  <div className="swatches">{SKINS.map((c, i) => <button key={c} className={prof.skin === i ? 'on' : ''} style={{ background: c }} onClick={() => setProf({ ...prof, skin: i })} aria-label={`Skin ${i + 1}`} />)}</div>
                  <div className="swatches">{HAIRS.map((c, i) => <button key={c} className={prof.hair === i ? 'on' : ''} style={{ background: c }} onClick={() => setProf({ ...prof, hair: i })} aria-label={`Hair ${i + 1}`} />)}</div>
                  <div className="seg">{['Short', 'Long', 'Spiky', 'Cap'].map((s, i) => <button key={s} className={prof.hairStyle === i ? 'on' : ''} onClick={() => setProf({ ...prof, hairStyle: i })}>{s}</button>)}</div>
                </fieldset>
                <p className="muted small">{name || 'They'} will sit in {DEPARTMENTS.find((x) => x.id === def.department)?.label} and run on {snap.connections.find((c) => c.id === conn)?.label}.</p>
              </div>
            </div>
          )}
        </div>
        <footer className="hire-foot">
          {step > 0 && <button className="btn btn-ghost" onClick={() => setStep(step - 1)}>Back</button>}
          <span className="grow" />
          {step < 3 ? (
            <button className="btn btn-primary" disabled={!canNext} onClick={() => setStep(step + 1)}>Next</button>
          ) : (
            <button className="btn btn-primary" disabled={!canNext || busy} onClick={() => void hire()}>Hire {name.trim() || ''}</button>
          )}
        </footer>
      </div>
    </div>
  );
}

