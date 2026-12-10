// First-run setup: name the workspace, give it a folder, choose a starter team, get the manager ready.
import { useState } from 'react';
import type { Snapshot } from '../../../shared/api';
import { OFFICE_PACKS, applyCatalog, newCustomId, type WorkspaceKind } from '../../../shared/office';
import { ROLE_BY_ID, ROLE_DEFS, type RoleId } from '../../../shared/roles';
import { api, Icon, ROLE_COLOR, Wing, cleanError } from '../ui';
import { AccountsPanel } from '../views/Accounts';
import { Portrait } from './MemberPanel';

const STEPS = ['Workspace', 'Folder', 'Starter team', 'Manager'] as const;
const usable = (s: string) => s === 'verified_live' || s === 'installed';

export function Setup(props: { snap: Snapshot; onChange: () => Promise<void>; onError: (m: string) => void; onDone: () => void; onOpenRepository: () => Promise<void> }) {
  const { snap } = props;
  const ws = snap.office.workspace;
  const [step, setStep] = useState(0);
  const [name, setName] = useState(ws.name);
  const [owner, setOwner] = useState(ws.owner);
  const [kind, setKind] = useState<WorkspaceKind>(ws.kind);
  const [about, setAbout] = useState(ws.about);
  const [ownCase, setOwnCase] = useState('');
  const pack = OFFICE_PACKS.find((p) => p.kind === kind) ?? OFFICE_PACKS[OFFICE_PACKS.length - 1]!;
  const [roles, setRoles] = useState<Set<RoleId>>(new Set(pack.roles));
  const [busy, setBusy] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const manager = snap.workers.find((w) => w.id === snap.office.managerId);
  const hiredRoles = new Set(snap.workers.filter((w) => !w.archived && w.role !== 'manager').map((w) => w.role));
  const live = snap.connections.filter((c) => c.kind !== 'fixture' && usable(c.probeState));

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await props.onChange();
    } catch (e) {
      props.onError(cleanError(e));
    } finally {
      setBusy(false);
    }
  };
  const saveWorkspace = () => run(async () => {
    let k = kind;
    if (kind === '__own') {
      // The owner's own use case: saved to the catalog so it can be tuned later under Customize studio.
      k = newCustomId('case', ownCase, OFFICE_PACKS.map((p) => p.kind));
      const cat = snap.office.catalog;
      applyCatalog(await api.setCatalog({ ...cat, packs: [...cat.packs, { kind: k, label: ownCase.trim(), blurb: about.trim().slice(0, 200), icon: 'sparkle', roles: [] }] }));
      setKind(k);
    }
    await api.setWorkspace({ name: name.trim(), owner: owner.trim(), kind: k, about: about.trim() });
    setRoles(new Set(OFFICE_PACKS.find((p) => p.kind === k)?.roles ?? []));
    setStep(1);
  });
  const hire = () => run(async () => {
    const want = [...roles].filter((r) => !hiredRoles.has(r));
    if (want.length) await api.hireRoles(want, manager?.connectionId ?? null);
    setStep(3);
  });
  const useConn = (id: string) => run(async () => {
    if (manager) await api.saveWorker({ ...manager, connectionId: id });
    await api.setDefaultConnection(id === 'conn_fixture' ? null : id);
    if (id !== 'conn_fixture') await api.useConnection(id, 'fixture');
  });
  const finish = () => run(async () => {
    await api.setWorkspace({ setupDone: true });
    props.onDone();
  });

  return (
    <div className="setup">
      <aside className="setup-side">
        <div className="setup-brand"><Wing size={30} /> <span>Specwing</span></div>
        <h1>Set up your studio</h1>
        <p>A manager who listens to you, and a team that does the work on your own computer with your own AI subscription.</p>
        <ol className="setup-steps">
          {STEPS.map((s, i) => <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''}><span>{i < step ? <Icon name="check" size={12} /> : i + 1}</span>{s}</li>)}
        </ol>
        {ws.setupDone && <button className="link-btn" onClick={props.onDone}>Close setup</button>}
      </aside>
      <main className="setup-main">
        {step === 0 && (
          <section className="setup-pane">
            <h2>What is this workspace for?</h2>
            <div className="form">
              <label>Workspace name<input value={name} autoFocus maxLength={80} placeholder="e.g. Northwind Studio" onChange={(e) => setName(e.target.value)} /></label>
              <label>What should the manager call you?<input value={owner} maxLength={60} placeholder="Your first name" onChange={(e) => setOwner(e.target.value)} /></label>
              <fieldset>
                <legend>Kind of work</legend>
                <div className="kinds">
                  {OFFICE_PACKS.map((p) => (
                    <button key={p.kind} className={`kind ${kind === p.kind ? 'on' : ''}`} onClick={() => setKind(p.kind)}>
                      <Icon name={p.icon} size={20} />
                      <strong>{p.label}</strong>
                      <em>{p.blurb}</em>
                    </button>
                  ))}
                  <button className={`kind own ${kind === '__own' ? 'on' : ''}`} onClick={() => setKind('__own')}>
                    <Icon name="pen" size={20} />
                    <strong>My own use case</strong>
                    {kind === '__own'
                      ? <input autoFocus value={ownCase} maxLength={60} placeholder="e.g. Restaurant marketing" onClick={(e) => e.stopPropagation()} onChange={(e) => setOwnCase(e.target.value)} />
                      : <em>Name it yourself. Pick the team next, and fine-tune it any time.</em>}
                  </button>
                </div>
              </fieldset>
              <label>In a sentence or two, what do you make? <span className="opt">Optional. Every team member reads this.</span>
                <textarea rows={2} value={about} maxLength={600} placeholder="We sell handmade ceramics online and post weekly on Instagram." onChange={(e) => setAbout(e.target.value)} />
              </label>
            </div>
            <div className="setup-foot"><span className="grow" /><button className="btn btn-primary" disabled={!name.trim() || busy || (kind === '__own' && !ownCase.trim())} onClick={() => void saveWorkspace()}>Continue</button></div>
          </section>
        )}
        {step === 1 && (
          <section className="setup-pane">
            <h2>Where should the team put their work?</h2>
            <p className="muted">Each member works on a separate copy and nothing lands until you say so. Your own unsaved changes are never touched.</p>
            {snap.projects.length > 0 && (
              <div className="folders">
                {snap.projects.map((p) => <div key={p.id} className="folder"><Icon name="folder" size={16} /> <strong>{p.name}</strong> <span className="muted ellipsis">{p.root}</span><Icon name="check" size={14} className="ok" /></div>)}
              </div>
            )}
            <div className="choices">
              <button className="choice" disabled={busy} onClick={() => void run(() => api.createWorkspace(name || 'My workspace'))}>
                <Icon name="plus" size={20} /><strong>Create a new folder</strong><span>Best if you are starting fresh. Specwing keeps it for you.</span>
              </button>
              <button className="choice" disabled={busy} onClick={() => void props.onOpenRepository()}>
                <Icon name="folder" size={20} /><strong>Use a folder I already have</strong><span>A Git repository on this computer, such as your app or website.</span>
              </button>
              <button className="choice" disabled={busy} onClick={() => void run(() => api.trySample())}>
                <Icon name="play" size={20} /><strong>Try the sample shop</strong><span>A small storefront to play with. Works offline.</span>
              </button>
            </div>
            <div className="setup-foot">
              <button className="btn btn-ghost" onClick={() => setStep(0)}>Back</button><span className="grow" />
              <button className="btn btn-primary" disabled={!snap.projects.length} onClick={() => setStep(2)}>Continue</button>
            </div>
          </section>
        )}
        {step === 2 && (
          <section className="setup-pane">
            <h2>Who should join on day one?</h2>
            <p className="muted">{pack.roles.length ? `Suggested for ${pack.label.toLowerCase()}.` : `Pick the people ${pack.label.toLowerCase()} needs.`} You can hire more, or create your own roles, later.</p>
            <div className="pack">
              {[...new Set([...pack.roles, ...ROLE_DEFS.filter((x) => x.id !== 'manager' && !x.hidden).map((x) => x.id)])].map((r) => {
                const def = ROLE_BY_ID[r]!;
                const on = roles.has(r) || hiredRoles.has(r);
                return (
                  <label key={r} className={`pack-role ${on ? 'on' : ''} ${pack.roles.includes(r) ? 'sug' : ''}`} style={{ ['--role' as any]: ROLE_COLOR[r] }}>
                    <input type="checkbox" checked={on} disabled={hiredRoles.has(r)} onChange={(e) => { const n = new Set(roles); if (e.target.checked) n.add(r); else n.delete(r); setRoles(n); }} />
                    <Portrait profile={{ title: '', skin: r.length % 6, hair: r.charCodeAt(1) % 8, hairStyle: r.length % 3 }} shirt={def.color} size={44} />
                    <span><strong>{def.label}</strong><em>{hiredRoles.has(r) ? 'Already on the team' : def.blurb}</em></span>
                  </label>
                );
              })}
            </div>
            <div className="setup-foot">
              <button className="btn btn-ghost" onClick={() => setStep(1)}>Back</button><span className="grow" />
              <button className="btn btn-ghost" onClick={() => setStep(3)}>Skip for now</button>
              <button className="btn btn-primary" disabled={busy || ![...roles].some((r) => !hiredRoles.has(r))} onClick={() => void hire()}>Hire {[...roles].filter((r) => !hiredRoles.has(r)).length} member{[...roles].filter((r) => !hiredRoles.has(r)).length === 1 ? '' : 's'}</button>
            </div>
          </section>
        )}
        {step === 3 && (
          <section className="setup-pane">
            <h2>Get {manager?.name ?? 'your manager'} ready</h2>
            <p className="muted">The manager and the team run on an AI coding agent installed on this computer, signed in with your own plan or an API key.</p>
            <div className="mgr-conns">
              {live.map((c) => (
                <button key={c.id} className={`mgr-conn ${manager?.connectionId === c.id ? 'on' : ''}`} disabled={busy} onClick={() => void useConn(c.id)}>
                  <Icon name="cpu" size={18} /><strong>{c.label}</strong><em>{c.version ?? 'Installed'}</em>
                  {manager?.connectionId === c.id && <Icon name="check" size={15} className="ok" />}
                </button>
              ))}
              <button className={`mgr-conn ${manager?.connectionId === 'conn_fixture' ? 'on' : ''}`} disabled={busy} onClick={() => void useConn('conn_fixture')}>
                <Icon name="play" size={18} /><strong>Demo mode</strong><em>Simulated work, no AI account needed</em>
                {manager?.connectionId === 'conn_fixture' && <Icon name="check" size={15} className="ok" />}
              </button>
            </div>
            {!live.length && <p className="muted small">No AI agent found on this computer yet. Install and sign in to one below, or start in demo mode.</p>}
            <button className="link-btn" onClick={() => setSignIn(!signIn)}>{signIn ? 'Hide sign-in' : 'Install or sign in to Claude Code, Codex or Gemini'}</button>
            {signIn && <div className="setup-accounts"><AccountsPanel snap={snap} onChange={props.onChange} onError={props.onError} compact /></div>}
            <div className="setup-foot">
              <button className="btn btn-ghost" onClick={() => setStep(2)}>Back</button><span className="grow" />
              <button className="btn btn-primary" disabled={busy} onClick={() => void finish()}>Open the studio</button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
