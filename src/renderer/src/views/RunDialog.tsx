import { useEffect, useMemo, useRef, useState } from 'react';
import type { AgentJob, DeliveryTargetKind, McpServer, RoleId, Skill, Snapshot, Task } from '../../../shared/api';
import { SKILL_CATALOG, type QuickAction } from '../../../shared/catalog';
import { api, Button, Chip, Icon, ROLE_COLOR, ROLE_LABEL, TARGET_TEXT, cleanError, initials, skillLabel } from '../ui';

export interface RunRequest {
  action?: QuickAction | null;
  workerIds?: string[];
  mode?: 'task' | 'job';
}

/**
 * One dialog for everything that starts work:
 *  - "Task": the full acceptance pipeline (criteria, checks, repair, review, delivery)
 *  - "Direct job": each selected agent works independently in its own worktree
 * Quick actions prefill the prompt, skills and MCP servers.
 */
export function RunDialog(props: {
  snap: Snapshot;
  request: RunRequest;
  projectId: string | null;
  onClose: () => void;
  onJobs: (jobs: AgentJob[]) => void;
  onTask: (t: Task) => void;
  onOpenSkills: () => void;
}) {
  const { snap, request } = props;
  const action = request.action ?? null;
  const [mode, setMode] = useState<'task' | 'job'>(request.mode ?? action?.mode ?? (request.workerIds?.length ? 'job' : 'task'));
  const [repo, setRepo] = useState(props.projectId ?? snap.projects[0]?.id ?? '');
  const project = snap.projects.find((p) => p.id === repo);
  const [prompt, setPrompt] = useState(action?.template ?? '');
  const [title, setTitle] = useState('');
  const [readonly, setReadonly] = useState(Boolean(action?.readonly));
  const [target, setTarget] = useState<DeliveryTargetKind>(action?.target ?? (project?.remoteUrl ? 'pull_request' : project?.isSample ? 'staging' : 'local_patch'));
  const [skills, setSkills] = useState<Skill[]>([]);
  const [mcp, setMcp] = useState<McpServer[]>([]);
  const [pickedSkills, setPickedSkills] = useState<string[]>(action?.skills ?? []);
  const [pickedMcp, setPickedMcp] = useState<string[]>(action?.mcp ?? []);
  const [installing, setInstalling] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(`run-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const text = useRef<HTMLTextAreaElement>(null);

  const workers = useMemo(() => snap.workers.filter((w) => !w.archived), [snap.workers]);
  const busyIds = new Set(snap.jobs.filter((j) => j.status === 'running').map((j) => j.workerId));
  const defaultAgent = () => {
    const role = action?.role ?? 'developer';
    return workers.find((w) => w.active && w.role === role && !busyIds.has(w.id))?.id ?? workers.find((w) => w.active && !busyIds.has(w.id))?.id;
  };
  const [agents, setAgents] = useState<string[]>(() => (request.workerIds?.length ? request.workerIds : [defaultAgent()].filter((x): x is string => !!x)));

  useEffect(() => {
    void api.listSkills().then(setSkills);
    void api.listMcp().then(setMcp);
    setTimeout(() => {
      const el = text.current;
      if (!el) return;
      el.focus();
      const i = el.value.indexOf(': \n');
      const at = i >= 0 ? i + 2 : el.value.length;
      el.setSelectionRange(at, at);
    }, 30);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [props]);

  const installed = new Set(skills.map((s) => s.id));
  const missing = pickedSkills.filter((s) => !installed.has(s));
  const skillChoices = [...new Set([...skills.map((s) => s.id), ...pickedSkills])];

  const install = async (id: string) => {
    const c = SKILL_CATALOG.find((x) => x.id === id);
    if (!c) return;
    setInstalling(id);
    setError(null);
    try {
      await api.installSkillGit(c.repo, c.path);
      setSkills(await api.listSkills());
    } catch (e) {
      setError(cleanError(e));
    } finally {
      setInstalling(null);
    }
  };

  const submit = async () => {
    if (!repo) return setError('Open a repository first.');
    if (!prompt.trim()) return setError('Describe the work.');
    setBusy(true);
    setError(null);
    try {
      // Requested MCP servers that are switched off get switched on (the owner just chose them).
      for (const id of pickedMcp) {
        const s = mcp.find((m) => m.id === id);
        if (s && !s.enabled) await api.saveMcp({ ...s, enabled: true });
      }
      const usableSkills = pickedSkills.filter((s) => installed.has(s));
      if (mode === 'job') {
        if (!agents.length) throw new Error('Choose at least one agent.');
        const jobs: AgentJob[] = [];
        const errors: string[] = [];
        for (const workerId of agents) {
          try {
            jobs.push(await api.startJob({
              workerId, projectId: repo, prompt, title: title.trim() || null, skills: usableSkills, mcp: pickedMcp,
              mode: readonly ? 'readonly' : 'worktree', quickAction: action?.id ?? null,
            }));
          } catch (e) {
            errors.push(cleanError(e));
          }
        }
        if (jobs.length) props.onJobs(jobs);
        if (errors.length) {
          setError(errors.join(' '));
          setBusy(false);
          if (jobs.length) setAgents(agents.filter((a) => !jobs.some((j) => j.workerId === a)));
          return;
        }
      } else {
        const overrides: Partial<Record<RoleId, string>> = {};
        for (const id of agents) {
          const w = workers.find((x) => x.id === id);
          if (w) overrides[w.role] = w.id;
        }
        const t = await api.assignTask({
          projectId: repo, brief: prompt, title: title.trim() || null, target, idempotencyKey: key.current, workerOverrides: overrides,
          skills: usableSkills, mcp: pickedMcp, quickAction: action?.id ?? null,
        });
        props.onTask(t);
      }
    } catch (e) {
      setError(cleanError(e));
      setBusy(false);
    }
  };

  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <form className="modal run-dialog" onSubmit={(e) => { e.preventDefault(); void submit(); }} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit(); }}>
        <header>
          <h2><span className="qa-icon"><Icon name={action?.icon ?? (mode === 'job' ? 'send' : 'play')} size={16} /></span> {action?.title ?? (mode === 'job' ? 'Assign a job' : 'Assign task')}</h2>
          <button type="button" className="icon-btn" onClick={props.onClose} aria-label="Close"><Icon name="x" /></button>
        </header>

        <div className="seg wide" role="radiogroup" aria-label="How the work runs">
          <button type="button" className={mode === 'job' ? 'active' : ''} onClick={() => setMode('job')} role="radio" aria-checked={mode === 'job'}>
            <Icon name="send" size={13} /> Direct job <span className="muted small">· each agent works on its own</span>
          </button>
          <button type="button" className={mode === 'task' ? 'active' : ''} onClick={() => setMode('task')} role="radio" aria-checked={mode === 'task'}>
            <Icon name="check" size={13} /> Full task <span className="muted small">· acceptance, checks, review</span>
          </button>
        </div>

        <div className="row2">
          <label className="field">
            <span>Repository</span>
            <select value={repo} onChange={(e) => setRepo(e.target.value)}>
              {snap.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Title <em>optional</em></span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Derived from the description" />
          </label>
        </div>

        <fieldset className="field">
          <legend>{mode === 'job' ? 'Agents — one independent job each' : 'Agents — override the team default for their role'}</legend>
          <div className="agent-pick">
            {workers.map((w) => {
              const on = agents.includes(w.id);
              const b = busyIds.has(w.id) && mode === 'job';
              return (
                <button type="button" key={w.id} className={`agent-pill ${on ? 'on' : ''}`} disabled={!w.active || b} onClick={() => toggle(agents, setAgents, w.id)}
                  title={`${ROLE_LABEL[w.role]}${b ? ' · busy' : ''}${!w.active ? ' · paused' : ''}`} style={{ ['--role' as any]: ROLE_COLOR[w.role] }}>
                  <span className="ac-avatar xs">{initials(w.name)}</span> {w.name}{b ? <em> busy</em> : null}
                </button>
              );
            })}
          </div>
        </fieldset>

        <label className="field">
          <span>What should {mode === 'job' && agents.length > 1 ? 'each agent' : 'the agent'} do?</span>
          <textarea ref={text} rows={7} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Describe the work in plain language." />
        </label>

        {mode === 'task' ? (
          <label className="field">
            <span>Done means</span>
            <select value={target} onChange={(e) => setTarget(e.target.value as DeliveryTargetKind)}>
              {(['pull_request', 'staging', 'local_patch'] as DeliveryTargetKind[]).map((t) => (
                <option key={t} value={t} disabled={t === 'pull_request' && !project?.remoteUrl}>{TARGET_TEXT[t]}{t === 'pull_request' && !project?.remoteUrl ? ' (no GitHub remote)' : ''}</option>
              ))}
            </select>
          </label>
        ) : (
          <label className="check small"><input type="checkbox" checked={readonly} onChange={(e) => setReadonly(e.target.checked)} /> Read-only: inspect and report, no file changes (otherwise a new worktree and branch per agent)</label>
        )}

        <fieldset className="field">
          <legend>Skills <button type="button" className="link small" onClick={props.onOpenSkills}>Manage</button></legend>
          <div className="chips">
            {skillChoices.length === 0 && <span className="muted small">No skills installed yet.</span>}
            {skillChoices.map((id) => {
              const have = installed.has(id);
              return have ? (
                <Chip key={id} on={pickedSkills.includes(id)} icon="sparkle" onClick={() => toggle(pickedSkills, setPickedSkills, id)}>{skillLabel(skills.find((s) => s.id === id) ?? { id, name: id })}</Chip>
              ) : (
                <span key={id} className="chip chip-missing">
                  <Icon name="sparkle" size={12} /> {id}
                  <button type="button" className="link small" disabled={installing !== null} onClick={() => void install(id)}>{installing === id ? 'Installing…' : 'Install'}</button>
                </span>
              );
            })}
          </div>
        </fieldset>
        <fieldset className="field">
          <legend>MCP servers</legend>
          <div className="chips">
            {mcp.map((m) => (
              <Chip key={m.id} on={pickedMcp.includes(m.id)} icon="plug" onClick={() => toggle(pickedMcp, setPickedMcp, m.id)} title={`${m.command} ${m.args.join(' ')}${m.enabled ? '' : ' · switched on when you run this'}`}>
                {m.label}{!m.enabled && <em className="off"> off</em>}
              </Chip>
            ))}
          </div>
          <span className="muted small">Claude Code and Codex agents receive these. The demo fixture only simulates them.</span>
        </fieldset>

        {action?.note && <div className="banner banner-info"><Icon name="warn" size={14} /> <span>{action.note}</span></div>}
        {missing.length > 0 && <div className="banner banner-warn"><Icon name="warn" size={14} /> <span>Not installed yet: {missing.join(', ')}. Install to give it to the agent, or run without it.</span></div>}
        {error && <div className="banner banner-warn" role="alert"><Icon name="warn" size={14} /> <span>{error}</span></div>}
        <footer>
          <span className="muted small">Ctrl+Enter to start</span>
          <Button onClick={props.onClose}>Cancel</Button>
          <Button kind="primary" type="submit" icon={mode === 'job' ? 'send' : 'play'} disabled={busy || (mode === 'job' && !agents.length)}>
            {busy ? 'Starting…' : mode === 'job' ? (agents.length > 1 ? `Start ${agents.length} jobs` : 'Start job') : 'Assign task'}
          </Button>
        </footer>
      </form>
    </div>
  );
}
