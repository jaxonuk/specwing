import { useEffect, useMemo, useRef, useState } from 'react';
import type { Snapshot, Task, DeliveryTargetKind, RoleId, Skill, McpServer, GithubIssue } from '../../../shared/api';
import { api, Button, Chip, Icon, cleanError, skillLabel } from '../ui';

const SAMPLE_BRIEF = 'Customers can add sold-out sizes to their cart. Fix the size picker and the cart check. Make sure switching colors still works.';

const TARGETS: { id: DeliveryTargetKind; label: string; detail: string; uses: string }[] = [
  { id: 'pull_request', label: 'Prepare pull request', detail: 'A branch and one pull request with the acceptance record, patch and check results. Marked ready only when every criterion and required check passes.', uses: 'Pushes a branch and opens a PR through your GitHub CLI sign-in.' },
  { id: 'staging', label: 'Deliver to staging', detail: 'Runs the repository’s approved staging path, verifies the served revision, then smoke-checks the assigned behavior.', uses: 'Starts the approved staging target (Local staging for the sample). No production release.' },
  { id: 'local_patch', label: 'Local patch (offline)', detail: 'A tested branch in a local worktree and a downloadable patch, verified against a fresh clone at the base.', uses: 'No network or remote actions.' },
];

export function NewTask({ snap, projectId, onClose, onAssigned }: { snap: Snapshot; projectId: string | null; onClose: () => void; onAssigned: (t: Task) => void }) {
  const [repo, setRepo] = useState(projectId ?? snap.projects[0]?.id ?? '');
  const project = snap.projects.find((p) => p.id === repo);
  const [brief, setBrief] = useState(project?.isSample ? SAMPLE_BRIEF : '');
  const [issueUrl, setIssueUrl] = useState('');
  const [picker, setPicker] = useState(false);
  const [issueQ, setIssueQ] = useState('');
  const [issues, setIssues] = useState<GithubIssue[] | null>(null);
  const [issueErr, setIssueErr] = useState<string | null>(null);
  const loadIssues = async (q: string) => {
    setIssues(null);
    setIssueErr(null);
    try {
      setIssues((await api.githubIssues(repo, q)).issues);
    } catch (e) {
      setIssueErr(cleanError(e));
    }
  };
  const [target, setTarget] = useState<DeliveryTargetKind>(project?.remoteUrl ? 'pull_request' : project?.isSample ? 'staging' : 'local_patch');
  const [showPrefs, setShowPrefs] = useState(false);
  const [repairs, setRepairs] = useState(2);
  const [overrides, setOverrides] = useState<Partial<Record<RoleId, string>>>({});
  const [busy, setBusy] = useState(false);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [mcp, setMcp] = useState<McpServer[]>([]);
  const [pickedSkills, setPickedSkills] = useState<string[]>([]);
  const [pickedMcp, setPickedMcp] = useState<string[]>([]);
  useEffect(() => {
    void api.listSkills().then(setSkills).catch(() => undefined);
    void api.listMcp().then((m) => setMcp(m.filter((x) => x.enabled))).catch(() => undefined);
    void api.getAppSettings().then((s) => {
      if (s.defaultRepairRounds !== undefined) setRepairs(s.defaultRepairRounds);
      if (s.defaultTarget && !(s.defaultTarget === 'pull_request' && !project?.remoteUrl) && !(s.defaultTarget === 'staging' && !project?.isSample)) setTarget(s.defaultTarget);
    }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(`assign-${Date.now()}-${Math.random().toString(36).slice(2)}`); // one key per dialog: double Assign is idempotent
  const text = useRef<HTMLTextAreaElement>(null);

  useEffect(() => text.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const developers = useMemo(() => snap.workers.filter((w) => !w.archived && w.active), [snap.workers]);
  const prDisabled = !project?.remoteUrl;

  const submit = async () => {
    if (!repo) return setError('Choose a repository.');
    if (!brief.trim() && !issueUrl.trim()) return setError('Describe the ticket or paste a GitHub issue URL.');
    setBusy(true);
    setError(null);
    try {
      const t = await api.assignTask({ projectId: repo, brief, issueUrl: issueUrl.trim() || null, target, idempotencyKey: key.current, maxRepairRounds: repairs, workerOverrides: overrides, skills: pickedSkills, mcp: pickedMcp });
      onAssigned(t);
    } catch (e) {
      setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal new-task" onSubmit={(e) => { e.preventDefault(); void submit(); }} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit(); }}>
        <header>
          <h2>Assign task</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </header>
        <label className="field">
          <span>Repository</span>
          <select value={repo} onChange={(e) => setRepo(e.target.value)}>
            {snap.projects.map((p) => <option key={p.id} value={p.id}>{p.name}{p.remoteUrl ? '' : ' · no remote'}</option>)}
          </select>
        </label>
        <label className="field">
          <span>What should change?</span>
          <textarea ref={text} rows={6} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Describe the ticket the way the client said it. Specwing turns it into observable acceptance criteria." />
        </label>
        <div className="field">
          <span>GitHub issue <em>optional — #123, an issue URL, or pick one</em></span>
          <div className="row-inline">
            <input className="grow" value={issueUrl} onChange={(e) => setIssueUrl(e.target.value)} placeholder={project?.remoteUrl && /github\.com/i.test(project.remoteUrl) ? '#123 or https://github.com/owner/repo/issues/123' : 'https://github.com/owner/repo/issues/123'} />
            {project?.remoteUrl && /github\.com/i.test(project.remoteUrl) && <Button small icon="search" onClick={() => { setPicker(!picker); if (!picker) void loadIssues(''); }}>{picker ? 'Hide issues' : 'Browse issues'}</Button>}
          </div>
          {picker && (
            <div className="issue-picker">
              <div className="palette-input boxed small"><Icon name="search" size={13} /><input value={issueQ} onChange={(e) => setIssueQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void loadIssues(issueQ); } }} placeholder="Search open issues (Enter) — e.g. label:bug" /></div>
              {issueErr ? <div className="banner banner-warn small"><Icon name="warn" size={13} /> <span>{issueErr}</span></div>
                : issues === null ? <div className="muted small">Loading issues…</div>
                : !issues.length ? <div className="muted small">No open issues match.</div>
                : (
                  <ul>
                    {issues.map((i) => (
                      <li key={i.number}>
                        <button type="button" className={issueUrl === i.url ? 'on' : ''} onClick={() => { setIssueUrl(i.url); setPicker(false); }}>
                          <span className="muted">#{i.number}</span> <span className="grow ellipsis">{i.title}</span>
                          {i.labels.slice(0, 2).map((l) => <span key={l} className="mini-chip">{l}</span>)}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
            </div>
          )}
        </div>
        <fieldset className="targets">
          <legend>Done means</legend>
          {TARGETS.map((t) => {
            const disabled = t.id === 'pull_request' && prDisabled;
            return (
              <label key={t.id} className={`target ${target === t.id ? 'selected' : ''} ${disabled ? 'disabled' : ''}`}>
                <input type="radio" name="target" checked={target === t.id} disabled={disabled} onChange={() => setTarget(t.id)} />
                <div>
                  <strong>{t.label}{t.id === 'staging' && project?.isSample ? ' · Local staging' : ''}</strong>
                  <p>{disabled ? 'This repository has no GitHub remote.' : t.detail}</p>
                  {target === t.id && <p className="uses"><Icon name="eye" size={12} /> {t.uses}</p>}
                </div>
              </label>
            );
          })}
        </fieldset>
        {(skills.length > 0 || mcp.length > 0) && (
          <fieldset className="field">
            <legend>Skills & tools for this task <em>added to each agent's loadout</em></legend>
            <div className="chips">
              {skills.map((s) => <Chip key={s.id} icon="sparkle" on={pickedSkills.includes(s.id)} onClick={() => setPickedSkills(pickedSkills.includes(s.id) ? pickedSkills.filter((x) => x !== s.id) : [...pickedSkills, s.id])}>{skillLabel(s)}</Chip>)}
              {mcp.map((m) => <Chip key={m.id} icon="plug" on={pickedMcp.includes(m.id)} onClick={() => setPickedMcp(pickedMcp.includes(m.id) ? pickedMcp.filter((x) => x !== m.id) : [...pickedMcp, m.id])}>{m.label}</Chip>)}
            </div>
          </fieldset>
        )}
        <button type="button" className="disclosure" onClick={() => setShowPrefs(!showPrefs)} aria-expanded={showPrefs}>
          {showPrefs ? '▾' : '▸'} Assignment preferences
        </button>
        {showPrefs && (
          <div className="prefs">
            <label className="field inline">
              <span>Automatic repair rounds</span>
              <input type="number" min={0} max={5} value={repairs} onChange={(e) => setRepairs(Number(e.target.value))} />
            </label>
            {(['analyst', 'developer', 'qa', 'reviewer'] as RoleId[]).map((role) => (
              <label key={role} className="field inline">
                <span>{role === 'qa' ? 'QA' : role[0]!.toUpperCase() + role.slice(1)}</span>
                <select value={overrides[role] ?? ''} onChange={(e) => setOverrides({ ...overrides, [role]: e.target.value || undefined })}>
                  <option value="">Team default</option>
                  {developers.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.role})</option>)}
                </select>
              </label>
            ))}
          </div>
        )}
        {error && <div className="banner banner-warn"><Icon name="warn" /> {error}</div>}
        <footer>
          <span className="muted small">Ctrl+Enter to assign</span>
          <Button onClick={onClose}>Cancel</Button>
          <Button kind="primary" type="submit" icon="play" disabled={busy}>{busy ? 'Assigning…' : 'Assign'}</Button>
        </footer>
      </form>
    </div>
  );
}
