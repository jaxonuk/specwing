// One team member: profile, access, messages, memory and the live work session.
import { useEffect, useMemo, useState } from 'react';
import type { AgentJob, AgentProfile, Snapshot, UiState, Worker } from '../../../shared/api';
import { PERMISSIONS, ACCESS_PRESETS } from '../../../shared/api';
import { DEPARTMENTS, ROLE_BY_ID } from '../../../shared/roles';
import { api, Icon, ROLE_COLOR, ago, cleanError, skillLabel } from '../ui';
import { HAIRS, HAIR_STYLES, SKINS, defaultProfile } from '../views/pixel';
import { Avatar } from './Avatar';
import { poseOf } from './OfficeView';

type Tab = NonNullable<UiState['memberTab']>;
const TABS: [Tab, string][] = [['profile', 'Profile'], ['access', 'Access'], ['messages', 'Messages'], ['memory', 'Memory'], ['work', 'Work']];

export function Portrait({ profile, shirt, size = 64, pose = 'idle' }: { profile: AgentProfile; shirt: string; size?: number; pose?: 'idle' | 'working' | 'waiting' | 'paused' }) {
  return (
    <svg width={size} height={size} viewBox="-19 -57 38 40" aria-hidden="true" className="portrait">
      <Avatar profile={profile} shirt={shirt} pose={pose} facing="front" />
    </svg>
  );
}

export function MemberPanel(props: {
  snap: Snapshot; workerId: string; tab: Tab; setTab: (t: Tab) => void; onClose: () => void; onChange: () => Promise<void>; onError: (m: string) => void;
  onOpenJob: (j: AgentJob) => void; onOpenTerminal: (j: AgentJob) => void; onSkills: (workerId: string) => void; log: (workerId: string) => string; tick: number; projectId: string | null;
}) {
  const { snap } = props;
  const w0 = snap.workers.find((w) => w.id === props.workerId);
  const [w, setW] = useState<Worker | null>(w0 ?? null);
  const [prof, setProf] = useState<AgentProfile>(snap.profiles[props.workerId] ?? defaultProfile(props.workerId));
  const [dirty, setDirty] = useState(false);
  const [notes, setNotes] = useState<string[]>(snap.office.memory[props.workerId] ?? []);
  const [note, setNote] = useState('');
  const [direct, setDirect] = useState('');
  useEffect(() => {
    setW(snap.workers.find((x) => x.id === props.workerId) ?? null);
    setProf(snap.profiles[props.workerId] ?? defaultProfile(props.workerId));
    setNotes(snap.office.memory[props.workerId] ?? []);
    setDirty(false);
  }, [props.workerId]);
  const act = snap.activity.find((a) => a.workerId === props.workerId);
  const jobs = useMemo(() => snap.jobs.filter((j) => j.workerId === props.workerId), [snap.jobs, props.workerId]);
  if (!w || !w0) return null;
  const def = ROLE_BY_ID[w.role];
  const dept = DEPARTMENTS.find((d) => d.id === def?.department);
  const isManager = w.role === 'manager';
  const pose = poseOf(w0, act);
  const edit = (p: Partial<Worker>) => { setW({ ...w, ...p }); setDirty(true); };
  const editProf = (p: Partial<AgentProfile>) => { setProf({ ...prof, ...p }); setDirty(true); };
  const save = async () => {
    try {
      await api.saveWorker(w);
      await api.setProfile(w.id, prof);
      setDirty(false);
      await props.onChange();
    } catch (e) {
      props.onError(cleanError(e));
    }
  };
  const saveNotes = async (next: string[]) => {
    setNotes(next);
    try { await api.setMemory(w.id, next); await props.onChange(); } catch (e) { props.onError(cleanError(e)); }
  };
  const running = jobs.find((j) => j.status === 'running');
  const handoffs = snap.office.thread.flatMap((m) => m.handoffs.filter((h) => h.workerId === w.id).map((h) => ({ ...h, at: m.at })));
  const loadout = snap.loadouts[w.id] ?? { skills: [], mcp: [] };

  return (
    <aside className="member" aria-label={`${w.name}`}>
      <header className="member-head" style={{ ['--role' as any]: ROLE_COLOR[w.role] }}>
        <Portrait profile={prof} shirt={ROLE_COLOR[w.role] ?? '#888'} size={58} pose={pose} />
        <div className="member-id">
          <h2>{w.name}</h2>
          <p>{prof.title || def?.title} · {dept?.label}</p>
          <span className={`state st-${pose}`}>{pose === 'working' ? `Working on “${act?.title}”` : pose === 'waiting' ? 'Waiting on you' : pose === 'paused' ? 'Paused' : 'Free'}</span>
        </div>
        <button className="icon-btn" onClick={props.onClose} aria-label="Close"><Icon name="x" size={15} /></button>
      </header>
      <nav className="member-tabs" role="tablist">
        {TABS.map(([id, label]) => <button key={id} role="tab" aria-selected={props.tab === id} className={props.tab === id ? 'on' : ''} onClick={() => props.setTab(id)}>{label}</button>)}
      </nav>
      <div className="member-body">
        {props.tab === 'profile' && (
          <div className="form">
            <label>Name<input value={w.name} maxLength={40} onChange={(e) => edit({ name: e.target.value })} /></label>
            <label>Job title<input value={prof.title} maxLength={40} placeholder={def?.title} onChange={(e) => editProf({ title: e.target.value })} /></label>
            <label>Job description<textarea rows={6} value={w.instructions} maxLength={8000} onChange={(e) => edit({ instructions: e.target.value })} /></label>
            <fieldset className="looks">
              <legend>Look</legend>
              <div className="swatches">{SKINS.map((c, i) => <button key={c} className={prof.skin === i ? 'on' : ''} style={{ background: c }} onClick={() => editProf({ skin: i })} aria-label={`Skin ${i + 1}`} />)}</div>
              <div className="swatches">{HAIRS.map((c, i) => <button key={c} className={prof.hair === i ? 'on' : ''} style={{ background: c }} onClick={() => editProf({ hair: i })} aria-label={`Hair color ${i + 1}`} />)}</div>
              <div className="seg">{HAIR_STYLES.map((s, i) => <button key={s} className={prof.hairStyle === i ? 'on' : ''} onClick={() => editProf({ hairStyle: i })}>{s}</button>)}</div>
            </fieldset>
            <div className="row-actions">
              {!isManager && <button className="btn btn-sm" onClick={() => edit({ active: !w.active })}>{w.active ? 'Pause' : 'Resume'}</button>}
              {!isManager && <button className="btn btn-sm btn-danger" onClick={async () => { if (confirm(`Remove ${w.name} from the studio? Their finished work stays.`)) { await api.saveWorker({ ...w, archived: true }); await props.onChange(); props.onClose(); } }}>Remove from studio</button>}
            </div>
          </div>
        )}
        {props.tab === 'access' && (
          <div className="form">
            <label>Runs on
              <select value={w.connectionId} onChange={(e) => edit({ connectionId: e.target.value })}>
                {snap.connections.map((c) => <option key={c.id} value={c.id}>{c.label}{c.probeState === 'not_installed' ? ' (not installed)' : c.probeState === 'authentication_required' ? ' (sign in needed)' : ''}</option>)}
              </select>
            </label>
            <label>Model <input value={w.model ?? ''} placeholder="Provider default" onChange={(e) => edit({ model: e.target.value || null })} /></label>
            <fieldset>
              <legend>What {w.name} may do</legend>
              <div className="seg wrap">
                {ACCESS_PRESETS.map((p) => <button key={p.id} className={p.ops.length === w.operations.length && p.ops.every((o) => w.operations.includes(o)) ? 'on' : ''} onClick={() => edit({ operations: [...p.ops] })}>{p.label}</button>)}
              </div>
              <div className="perms">
                {PERMISSIONS.map((p) => (
                  <label key={p.id} className="mperm" title={p.detail}>
                    <input type="checkbox" checked={w.operations.includes(p.id)} onChange={(e) => edit({ operations: e.target.checked ? [...w.operations, p.id] : w.operations.filter((o) => o !== p.id) })} />
                    <span><strong>{p.label}</strong><em>{p.detail}</em></span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>Skills and tools</legend>
              <div className="chips">
                {!loadout.skills.length && !loadout.mcp.length && <span className="muted small">None yet.</span>}
                {loadout.skills.map((s) => <span key={s} className="chip on">{skillLabel({ id: s, name: s })}</span>)}
                {loadout.mcp.map((m) => <span key={m} className="chip"><Icon name="plug" size={11} /> {m}</span>)}
              </div>
              <button className="btn btn-sm" onClick={() => props.onSkills(w.id)}>Change skills and tools</button>
            </fieldset>
          </div>
        )}
        {props.tab === 'messages' && (
          <div className="list">
            {!handoffs.length && !jobs.length && <p className="muted">No work yet. When the manager hands {w.name} something, it shows up here.</p>}
            {jobs.map((j) => {
              const h = handoffs.find((x) => x.jobId === j.id);
              return (
                <button key={j.id} className="mrow" onClick={() => props.onOpenJob(j)}>
                  <span className={`hs hs-${j.status}`}>{j.status === 'running' ? 'working' : j.status}</span>
                  <span className="mrow-main"><strong className="ellipsis">{j.title}</strong><em className="ellipsis-2">{j.summary ?? j.prompt}</em></span>
                  <time>{h ? 'from manager · ' : ''}{ago(j.createdAt)}</time>
                </button>
              );
            })}
          </div>
        )}
        {props.tab === 'memory' && (
          <div className="form">
            <p className="muted small">Short notes {w.name} keeps in mind on every job: preferences, names, decisions. Keep each one to a line.</p>
            <ul className="notes">
              {notes.map((n, i) => (
                <li key={i}><span>{n}</span><button className="icon-btn" aria-label="Forget this" onClick={() => void saveNotes(notes.filter((_, k) => k !== i))}><Icon name="x" size={12} /></button></li>
              ))}
              {!notes.length && <li className="muted">Nothing yet.</li>}
            </ul>
            <form className="note-add" onSubmit={(e) => { e.preventDefault(); if (note.trim()) { void saveNotes([...notes, note.trim()]); setNote(''); } }}>
              <input value={note} maxLength={300} placeholder="e.g. Our brand blue is #4C6FFF" onChange={(e) => setNote(e.target.value)} />
              <button className="btn btn-sm" type="submit" disabled={!note.trim()}>Add</button>
            </form>
          </div>
        )}
        {props.tab === 'work' && (
          <div className="form">
            {running ? (
              <>
                <div className="work-head"><strong className="ellipsis">{running.title}</strong><span className="muted small">started {ago(running.createdAt)}</span></div>
                <pre className="work-log" data-tick={props.tick}>{(props.log(w.id) || 'Starting…').replace(/\x1b\[[0-9;]*m/g, '').split('\n').slice(-60).join('\n')}</pre>
                <div className="row-actions">
                  <button className="btn btn-sm" onClick={() => props.onOpenTerminal(running)}><Icon name="terminal" size={13} /> Open in terminal</button>
                  <button className="btn btn-sm btn-danger" onClick={() => void api.cancelJob(running.id)}>Stop</button>
                </div>
              </>
            ) : isManager ? (
              <p className="muted">{w.name} works through the conversation. Use the Chat tab or the box on the studio floor.</p>
            ) : (
              <>
                <p className="muted small">{w.name} is free. Give them something directly, without going through the manager.</p>
                <textarea rows={4} value={direct} placeholder={def?.blurb} onChange={(e) => setDirect(e.target.value)} />
                <div className="row-actions">
                  <button className="btn btn-sm btn-primary" disabled={!direct.trim() || !props.projectId || !w.active} onClick={async () => {
                    try {
                      const j = await api.startJob({ workerId: w.id, projectId: props.projectId!, prompt: direct.trim() });
                      setDirect('');
                      await props.onChange();
                      props.onOpenJob(j);
                    } catch (e) { props.onError(cleanError(e)); }
                  }}>Start</button>
                  {!props.projectId && <span className="muted small">Open a workspace folder first.</span>}
                </div>
              </>
            )}
          </div>
        )}
      </div>
      {dirty && (props.tab === 'profile' || props.tab === 'access') && (
        <footer className="member-foot">
          <button className="btn btn-ghost btn-sm" onClick={() => { setW(w0); setProf(snap.profiles[w0.id] ?? defaultProfile(w0.id)); setDirty(false); }}>Discard</button>
          <button className="btn btn-primary btn-sm" onClick={() => void save()}>Save changes</button>
        </footer>
      )}
    </aside>
  );
}
