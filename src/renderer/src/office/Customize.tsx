// Customize the studio for any use case: kinds of work and their starter teams, departments, roles and the manager.
import { useMemo, useState } from 'react';
import type { Snapshot, StudioCatalog } from '../../../shared/api';
import { PERMISSIONS, ACCESS_PRESETS } from '../../../shared/api';
import { BUILTIN_DEPARTMENTS, BUILTIN_ROLES, DEPARTMENTS, ROLE_DEFS, type DepartmentDef, type RoleDef } from '../../../shared/roles';
import { OFFICE_PACKS, newCustomId, type OfficePack } from '../../../shared/office';
import { api, Icon, cleanError } from '../ui';

type Section = 'cases' | 'departments' | 'roles' | 'manager';
const SECTIONS: [Section, string, string][] = [
  ['cases', 'Use cases', 'Kinds of work and the team each one starts with.'],
  ['departments', 'Departments', 'The areas of the studio floor.'],
  ['roles', 'Roles', 'Who you can hire and what they are told to do.'],
  ['manager', 'Manager', 'Name and house rules for the manager.'],
];
const BUILTIN_PACK_IDS = ['software', 'creative', 'marketing', 'data', 'general'];
const csv = (v: string) => v.split(',').map((x) => x.trim()).filter(Boolean);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

export function Customize({ snap, onChange, onError }: { snap: Snapshot; onChange: () => Promise<void>; onError: (m: string) => void }) {
  const [section, setSection] = useState<Section>('cases');
  const [depts, setDepts] = useState<DepartmentDef[]>(() => clone(DEPARTMENTS));
  const [roles, setRoles] = useState<RoleDef[]>(() => clone(ROLE_DEFS));
  const [packs, setPacks] = useState<OfficePack[]>(() => clone(OFFICE_PACKS));
  const [dirty, setDirty] = useState(false);
  const [roleId, setRoleId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const touch = <T,>(set: (f: (x: T) => T) => void) => (f: (x: T) => T) => { set(f); setDirty(true); };
  const editDepts = touch(setDepts);
  const editRoles = touch(setRoles);
  const editPacks = touch(setPacks);

  const reset = () => {
    setDepts(clone(DEPARTMENTS));
    setRoles(clone(ROLE_DEFS));
    setPacks(clone(OFFICE_PACKS));
    setDirty(false);
  };
  const save = async () => {
    const strip = <T extends object>(o: T) => { const { custom: _c, ...rest } = o as T & { custom?: boolean }; return rest; };
    const catalog: StudioCatalog = {
      departments: depts.filter((d) => d.custom || !same(strip(d), strip(BUILTIN_DEPARTMENTS.find((b) => b.id === d.id)!))).map(strip),
      roles: roles.filter((r) => r.custom || !same(strip(r), strip(BUILTIN_ROLES.find((b) => b.id === r.id)!))).map(strip),
      packs: packs.map(strip),
    };
    setSaving(true);
    try {
      await api.setCatalog(catalog);
      await onChange();
      setDirty(false);
    } catch (e) {
      onError(cleanError(e));
    } finally {
      setSaving(false);
    }
  };

  const inUse = useMemo(() => new Set(snap.workers.filter((w) => !w.archived).map((w) => w.role)), [snap.workers]);
  const role = roles.find((r) => r.id === roleId) ?? null;
  const setRole = (patch: Partial<RoleDef>) => editRoles((rs) => rs.map((r) => (r.id === roleId ? { ...r, ...patch } : r)));
  const hireable = roles.filter((r) => r.id !== 'manager');

  return (
    <div className="cz">
      <nav className="cz-nav">
        <h1>Customize your studio</h1>
        <p>Shape Specwing Studio around the work you actually do. Changes apply to new hires; edit a member to change someone already on the team.</p>
        {SECTIONS.map(([id, label, hint]) => (
          <button key={id} className={section === id ? 'on' : ''} onClick={() => setSection(id)}><strong>{label}</strong><em>{hint}</em></button>
        ))}
      </nav>
      <div className="cz-main">
        {section === 'cases' && (
          <section className="cz-sec">
            <header><h2>Use cases</h2><button className="btn btn-sm" onClick={() => editPacks((ps) => [...ps, { kind: newCustomId('case', 'new', ps.map((p) => p.kind)), label: 'New use case', blurb: '', icon: 'sparkle', roles: [], custom: true }])}><Icon name="plus" size={13} /> Add use case</button></header>
            <p className="muted">A use case is a kind of work, like “Restaurant marketing” or “Mobile app”. It decides who is suggested when you set up a workspace.</p>
            {packs.map((p) => (
              <article key={p.kind} className="cz-card">
                <div className="cz-row">
                  <input className="cz-title" value={p.label} maxLength={60} onChange={(e) => editPacks((ps) => ps.map((x) => (x.kind === p.kind ? { ...x, label: e.target.value } : x)))} aria-label="Use case name" />
                  {snap.office.workspace.kind === p.kind && <span className="cz-tag">This workspace</span>}
                  <span className="grow" />
                  {p.custom || !BUILTIN_PACK_IDS.includes(p.kind)
                    ? <button className="icon-btn" title="Delete use case" onClick={() => editPacks((ps) => ps.filter((x) => x.kind !== p.kind))}><Icon name="trash" size={13} /></button>
                    : null}
                </div>
                <input value={p.blurb} maxLength={200} placeholder="One line about this kind of work" onChange={(e) => editPacks((ps) => ps.map((x) => (x.kind === p.kind ? { ...x, blurb: e.target.value } : x)))} />
                <div className="cz-chips">
                  {hireable.filter((r) => !r.hidden || p.roles.includes(r.id)).map((r) => {
                    const on = p.roles.includes(r.id);
                    return (
                      <button key={r.id} className={`cz-chip ${on ? 'on' : ''}`} style={{ ['--role' as any]: r.color }}
                        onClick={() => editPacks((ps) => ps.map((x) => (x.kind === p.kind ? { ...x, roles: on ? x.roles.filter((y) => y !== r.id) : [...x.roles, r.id] } : x)))}>
                        <i /> {r.label}
                      </button>
                    );
                  })}
                </div>
              </article>
            ))}
          </section>
        )}

        {section === 'departments' && (
          <section className="cz-sec">
            <header><h2>Departments</h2><button className="btn btn-sm" onClick={() => editDepts((ds) => [...ds, { id: newCustomId('dept', 'new', ds.map((d) => d.id)), label: 'New department', blurb: '', color: '#f59e0b', custom: true }])}><Icon name="plus" size={13} /> Add department</button></header>
            <p className="muted">Each department gets its own area and name plate on the studio floor.</p>
            <div className="cz-table">
              {depts.map((d) => {
                const members = roles.filter((r) => r.department === d.id).length;
                return (
                  <div key={d.id} className={`cz-drow ${d.hidden ? 'off' : ''}`}>
                    <input type="color" value={d.color} onChange={(e) => editDepts((ds) => ds.map((x) => (x.id === d.id ? { ...x, color: e.target.value } : x)))} aria-label="Color" />
                    <input value={d.label} maxLength={40} onChange={(e) => editDepts((ds) => ds.map((x) => (x.id === d.id ? { ...x, label: e.target.value } : x)))} aria-label="Name" />
                    <input value={d.blurb} maxLength={160} placeholder="What this department does" onChange={(e) => editDepts((ds) => ds.map((x) => (x.id === d.id ? { ...x, blurb: e.target.value } : x)))} aria-label="Description" />
                    <span className="muted small">{members} role{members === 1 ? '' : 's'}</span>
                    {d.id !== 'office' && (
                      <label className="cz-toggle" title="Hidden departments are not offered when hiring"><input type="checkbox" checked={!d.hidden} onChange={(e) => editDepts((ds) => ds.map((x) => (x.id === d.id ? { ...x, hidden: !e.target.checked } : x)))} /> Shown</label>
                    )}
                    {d.custom ? (
                      <button className="icon-btn" title={members ? 'Move its roles first' : 'Delete'} disabled={members > 0} onClick={() => editDepts((ds) => ds.filter((x) => x.id !== d.id))}><Icon name="trash" size={13} /></button>
                    ) : <span />}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {section === 'roles' && (
          <section className="cz-sec cz-roles">
            <div className="cz-rlist">
              <button className="btn btn-sm" onClick={() => {
                const id = newCustomId('role', 'new', roles.map((r) => r.id));
                editRoles((rs) => [...rs, { id, label: 'New role', title: 'New role', department: depts.find((d) => d.id !== 'office' && !d.hidden)?.id ?? 'creative', color: '#f59e0b', pipeline: false, instructions: '', operations: ['read', 'write', 'run_commands', 'network', 'mcp'], skills: [], mcp: [], names: [], blurb: '', keywords: [], custom: true }]);
                setRoleId(id);
              }}><Icon name="plus" size={13} /> New role</button>
              {depts.map((d) => {
                const rs = roles.filter((r) => r.department === d.id);
                if (!rs.length) return null;
                return (
                  <div key={d.id} className="cz-rgroup">
                    <h3><i style={{ background: d.color }} /> {d.label}</h3>
                    {rs.map((r) => (
                      <button key={r.id} className={`cz-ritem ${roleId === r.id ? 'on' : ''} ${r.hidden ? 'off' : ''}`} onClick={() => setRoleId(r.id)} style={{ ['--role' as any]: r.color }}>
                        <i /> <span className="ellipsis">{r.label}</span>{r.custom && <em>custom</em>}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
            <div className="cz-rform">
              {!role ? (
                <p className="muted">Pick a role to change its name, brief, access and the words that make the manager pick it, or create a new one for your use case.</p>
              ) : (
                <div className="form">
                  <div className="cz-row2">
                    <label>Role name<input value={role.label} maxLength={60} onChange={(e) => setRole({ label: e.target.value })} /></label>
                    <label>Job title on the name tag<input value={role.title} maxLength={40} onChange={(e) => setRole({ title: e.target.value })} /></label>
                  </div>
                  <div className="cz-row2">
                    <label>Department
                      <select value={role.department} disabled={role.id === 'manager'} onChange={(e) => setRole({ department: e.target.value })}>
                        {depts.filter((d) => d.id !== 'office' || role.id === 'manager').map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                      </select>
                    </label>
                    <label>Color<input type="color" value={role.color} onChange={(e) => setRole({ color: e.target.value })} /></label>
                  </div>
                  <label>One line for the hiring screen<input value={role.blurb} maxLength={200} onChange={(e) => setRole({ blurb: e.target.value })} /></label>
                  <label>Brief they read before every job<textarea rows={7} value={role.instructions} maxLength={8000} onChange={(e) => setRole({ instructions: e.target.value })} /></label>
                  {role.id !== 'manager' && (
                    <>
                      <label>Words that send work their way <span className="opt">Comma separated, any language</span>
                        <input value={(role.keywords ?? []).join(', ')} placeholder="menu, new dish, food photo" onChange={(e) => setRole({ keywords: csv(e.target.value) })} />
                      </label>
                      <fieldset>
                        <legend>Default access</legend>
                        <div className="seg wrap">
                          {ACCESS_PRESETS.map((p) => <button key={p.id} className={same([...p.ops].sort(), [...role.operations].sort()) ? 'on' : ''} onClick={() => setRole({ operations: [...p.ops] })}>{p.label}</button>)}
                        </div>
                        <div className="cz-perms">
                          {PERMISSIONS.map((p) => (
                            <label key={p.id} className="mperm" title={p.detail}>
                              <input type="checkbox" checked={role.operations.includes(p.id)} onChange={(e) => setRole({ operations: e.target.checked ? [...role.operations, p.id] : role.operations.filter((o) => o !== p.id) })} />
                              <span><strong>{p.label}</strong></span>
                            </label>
                          ))}
                        </div>
                      </fieldset>
                      <div className="cz-row2">
                        <label>Default skills <span className="opt">Skill ids</span><input value={role.skills.join(', ')} placeholder="frontend-design, pdf" onChange={(e) => setRole({ skills: csv(e.target.value) })} /></label>
                        <label>Suggested names<input value={role.names.join(', ')} placeholder="Ava, Liam" onChange={(e) => setRole({ names: csv(e.target.value) })} /></label>
                      </div>
                    </>
                  )}
                  <div className="row-actions">
                    {role.id !== 'manager' && <label className="cz-toggle"><input type="checkbox" checked={!role.hidden} onChange={(e) => setRole({ hidden: !e.target.checked })} /> Offer when hiring</label>}
                    <span className="grow" />
                    {!role.custom && <button className="btn btn-sm btn-ghost" onClick={() => { const b = BUILTIN_ROLES.find((x) => x.id === role.id); if (b) setRole(clone(b)); }}>Reset to default</button>}
                    {role.custom && (
                      <button className="btn btn-sm btn-danger" disabled={inUse.has(role.id)} title={inUse.has(role.id) ? 'Someone on the team has this role' : ''} onClick={() => { editRoles((rs) => rs.filter((r) => r.id !== role.id)); editPacks((ps) => ps.map((p) => ({ ...p, roles: p.roles.filter((r) => r !== role.id) }))); setRoleId(null); }}>Delete role</button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {section === 'manager' && <ManagerSection snap={snap} onChange={onChange} onError={onError} />}
      </div>
      {dirty && (
        <footer className="cz-save">
          <span>You have unsaved changes.</span>
          <button className="btn btn-ghost btn-sm" onClick={reset}>Discard</button>
          <button className="btn btn-primary btn-sm" disabled={saving} onClick={() => void save()}>Save changes</button>
        </footer>
      )}
    </div>
  );
}

function ManagerSection({ snap, onChange, onError }: { snap: Snapshot; onChange: () => Promise<void>; onError: (m: string) => void }) {
  const manager = snap.workers.find((w) => w.id === snap.office.managerId);
  const [name, setName] = useState(manager?.name ?? '');
  const [rules, setRules] = useState((snap.office.memory[manager?.id ?? ''] ?? []).join('\n'));
  const [saved, setSaved] = useState(false);
  if (!manager) return null;
  const save = async () => {
    try {
      await api.saveWorker({ ...manager, name: name.trim() || manager.name });
      await api.setMemory(manager.id, rules.split('\n').map((r) => r.trim()).filter(Boolean));
      await onChange();
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } catch (e) {
      onError(cleanError(e));
    }
  };
  return (
    <section className="cz-sec">
      <header><h2>Manager</h2></header>
      <div className="form narrow">
        <label>Name<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
        <label>House rules <span className="opt">One per line. The manager follows these when splitting and handing out work.</span>
          <textarea rows={8} value={rules} placeholder={'Keep replies short\nVideos go to Max first, then Ella writes the caption\nAsk me before anything that costs money'} onChange={(e) => setRules(e.target.value)} />
        </label>
        <div className="row-actions"><button className="btn btn-primary btn-sm" onClick={() => void save()}>Save manager</button>{saved && <span className="ok small">Saved</span>}</div>
      </div>
    </section>
  );
}
