import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Snapshot, UiState, MenuCommand, AgentActivity, AgentJob, LogChunk, Worker } from '../../shared/api';
import { QUICK_ACTIONS, type QuickAction } from '../../shared/catalog';
import { api, Icon, StatusPill, Button, Wing, WingSpinner, ROLE_COLOR, initials } from './ui';
import { Inbox } from './views/Inbox';
import { NewTask } from './views/NewTask';
import { TaskView } from './views/TaskView';
import { TeamView } from './views/Team';
import { PlaybookView } from './views/Playbook';
import { Palette, type PaletteItem } from './views/Palette';
import { PilotView } from './views/Pilot';
import { StudioView } from './views/Studio';
import { SkillsView } from './views/Skills';
import { SettingsView } from './views/Settings';
import { TerminalDock, type TermTab } from './views/Terminal';
import { RunDialog, type RunRequest } from './views/RunDialog';
import { QuickActionsModal } from './views/QuickActions';
import { DashboardView } from './views/Dashboard';
import { RepoView, RemoveRepoDialog } from './views/RepoView';
import { AgentEditor, newAgent } from './views/AgentEditor';
import { Onboarding } from './views/Onboarding';
import { TeamBuilderModal } from './views/TeamBuilder';

const DEFAULT_UI: UiState = {
  projectId: null, taskId: null, view: 'inbox', sidebarWidth: 248, inspectorWidth: 440, evidenceTab: 'record', inspectorTab: 'diff', drawerOpen: false, trayExplained: false,
  terminalOpen: false, terminalHeight: 280, showSplash: true, density: 'comfortable',
};

const VIEW_TITLE: Record<UiState['view'], string> = {
  inbox: 'Inbox', task: 'Task', team: 'Agents', playbook: 'Playbook', pilot: 'Pilot', studio: 'Studio', skills: 'Skills & MCP', settings: 'Settings', dashboard: 'Dashboard', repo: 'Repository',
};

const tid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [ui, setUiRaw] = useState<UiState>(DEFAULT_UI);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [run, setRun] = useState<RunRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [eventTick, setEventTick] = useState(0);
  const [focusRequest, setFocusRequest] = useState<{ kind: 'decision' | 'diff' | 'handoff'; n: number } | null>(null);
  const [selectedAgents, setSelectedAgents] = useState<string[]>([]);
  const [skillsTab, setSkillsTab] = useState<{ tab: 'installed' | 'catalog' | 'mcp' | 'loadouts'; worker: string | null } | null>(null);
  const [installedSkills, setInstalledSkills] = useState<Set<string>>(new Set());
  const [tabs, setTabs] = useState<TermTab[]>([]);
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [termTick, setTermTick] = useState(0);
  const [termMax, setTermMax] = useState(false);
  const [editAgent, setEditAgent] = useState<Worker | null>(null);
  const [removeRepo, setRemoveRepo] = useState<string | null>(null);
  const [onboarding, setOnboarding] = useState(false);
  const [teamBuilder, setTeamBuilder] = useState(false);
  const [ghWarn, setGhWarn] = useState<string | null>(null);
  const ghRemote = !!snap?.projects.some((p) => p.remoteUrl && /github\.com/i.test(p.remoteUrl));
  useEffect(() => {
    if (!ghRemote) return setGhWarn(null);
    void api.githubStatus().then((g) => setGhWarn(g.signedIn ? null : g.installed ? 'GitHub CLI is not signed in' : 'GitHub CLI is not installed')).catch(() => undefined);
  }, [ghRemote, ui.view]);
  const logs = useRef(new Map<string, string>()); // task id · worker:<id> · job:<id> · term:<id>
  const tabBuf = useRef(new Map<string, string>());
  const tabsRef = useRef<TermTab[]>([]);
  tabsRef.current = tabs;
  const uiLoaded = useRef(false);

  const setUi = useCallback((patch: Partial<UiState>) => {
    setUiRaw((prev) => {
      const next = { ...prev, ...patch };
      if (uiLoaded.current) void api.saveUiState(patch);
      return next;
    });
  }, []);

  const refresh = useCallback(async () => {
    try {
      setSnap(await api.snapshot());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  const refreshSkills = useCallback(() => void api.listSkills().then((s) => setInstalledSkills(new Set(s.map((x) => x.id)))).catch(() => undefined), []);

  useEffect(() => {
    void (async () => {
      const saved: Partial<UiState> = await api.loadUiState().catch(() => ({}));
      setUiRaw((u) => ({ ...u, ...saved }));
      if (!saved.onboarded) setOnboarding(true);
      uiLoaded.current = true;
      await refresh();
      refreshSkills();
    })();
  }, [refresh, refreshSkills]);

  // Live updates: events and jobs trigger a debounced snapshot; log chunks go to the matching terminals.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        void refresh();
        setEventTick((n) => n + 1);
      }, 120);
    };
    let logTimer: ReturnType<typeof setTimeout> | null = null;
    const append = (map: Map<string, string>, k: string, chunk: string) => map.set(k, ((map.get(k) ?? '') + chunk).slice(-200_000));
    const offEvent = api.onTaskEvent(soon);
    const offJob = api.onJob(soon);
    const offLog = api.onLog((l: LogChunk) => {
      if (l.termId) append(logs.current, `term:${l.termId}`, l.chunk);
      else if (l.jobId) append(logs.current, `job:${l.jobId}`, l.chunk);
      else append(logs.current, l.taskId, l.chunk);
      if (l.workerId) append(logs.current, `worker:${l.workerId}`, l.chunk);
      for (const t of tabsRef.current) {
        const hit = l.termId ? l.termId === t.termId
          : (t.kind === 'job' && l.jobId === t.refId) || (t.kind === 'task' && !l.jobId && l.taskId === t.refId);
        if (hit) append(tabBuf.current, t.id, l.chunk);
      }
      if (!logTimer) logTimer = setTimeout(() => { logTimer = null; setTermTick((n) => n + 1); }, 100);
    });
    return () => {
      offEvent();
      offJob();
      offLog();
    };
  }, [refresh]);

  // ------------------------------------------------------------------ terminals
  const openTab = useCallback((tab: Omit<TermTab, 'id' | 'termId'>) => {
    const existing = tabsRef.current.find((t) => t.kind === tab.kind && t.refId === tab.refId);
    if (existing) {
      setActiveTab(existing.id);
    } else {
      const t: TermTab = { ...tab, id: tid('tab'), termId: tid('term') };
      const seed = tab.kind === 'job' ? logs.current.get(`job:${tab.refId}`) : tab.kind === 'task' ? logs.current.get(tab.refId) : '';
      tabBuf.current.set(t.id, seed ?? '');
      if (tab.kind === 'job' && !seed) void api.jobLog(tab.refId).then((txt) => { if (!tabBuf.current.get(t.id)) { tabBuf.current.set(t.id, txt); setTermTick((n) => n + 1); } });
      setTabs((ts) => [...ts, t]);
      setActiveTab(t.id);
    }
    setUi({ terminalOpen: true });
  }, [setUi]);

  const openProjectTerminal = useCallback((projectId?: string | null) => {
    const pid = projectId ?? ui.projectId ?? snap?.projects[0]?.id;
    if (!pid) return setError('Open a repository first.');
    const p = snap?.projects.find((x) => x.id === pid);
    openTab({ kind: 'project', refId: pid, title: p?.name ?? 'Repository' });
  }, [ui.projectId, snap, openTab]);
  const selectAgent = useCallback((workerId: string) => {
    setSelectedAgents([workerId]);
    setUi({ view: 'studio' });
  }, [setUi]);
  const openJobTerminal = useCallback((j: AgentJob) => openTab({ kind: 'job', refId: j.id, title: `${j.workerName} · ${j.title}` }), [openTab]);
  const openShell = useCallback(() => openProjectTerminal(), [openProjectTerminal]);
  const closeTab = (id: string) => {
    const t = tabs.find((x) => x.id === id);
    if (t) void api.stopShell(t.termId).catch(() => undefined);
    tabBuf.current.delete(id);
    const rest = tabs.filter((x) => x.id !== id);
    setTabs(rest);
    if (activeTab === id) setActiveTab(rest[rest.length - 1]?.id ?? null);
    if (!rest.length) setUi({ terminalOpen: false });
  };

  const openTask = useCallback((taskId: string) => {
    const t = snap?.tasks.find((x) => x.id === taskId);
    setUi({ view: 'task', taskId, projectId: t?.projectId ?? ui.projectId });
  }, [snap, ui.projectId, setUi]);

  const openActivity = useCallback((a: AgentActivity) => {
    if (a.kind === 'task') openTask(a.refId);
    else {
      const j = snap?.jobs.find((x) => x.id === a.refId);
      if (j) openJobTerminal(j);
    }
  }, [openTask, openJobTerminal, snap]);

  useEffect(() => api.onOpenTask((id) => {
    if (id.startsWith('job_')) {
      const j = snap?.jobs.find((x) => x.id === id);
      if (j) openJobTerminal(j);
    } else setUi({ view: 'task', taskId: id });
  }), [setUi, snap, openJobTerminal]);

  const openRepository = useCallback(async () => {
    try {
      const r = await api.chooseRepository();
      if (r) {
        await refresh();
        setUi({ projectId: r.project.id, view: 'inbox' });
        if (r.dirty) setError(`${r.project.name} has uncommitted changes. Specwing works in separate worktrees and will not touch them.`);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }, [refresh, setUi]);

  const trySample = useCallback(async () => {
    try {
      const p = await api.trySample();
      await refresh();
      setUi({ projectId: p.id, view: 'inbox' });
      setNewTaskOpen(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [refresh, setUi]);

  const nextDecision = useCallback(() => {
    const t = snap?.tasks.find((x) => x.status === 'awaiting_decision' || x.status === 'blocked' || x.status === 'interrupted');
    if (t) {
      openTask(t.id);
      setFocusRequest({ kind: 'decision', n: Date.now() });
    }
  }, [snap, openTask]);

  const pickQuick = useCallback((a: QuickAction) => {
    setQuickOpen(false);
    setRun({ action: a, workerIds: selectedAgents.length && a.mode === 'job' ? selectedAgents : undefined });
  }, [selectedAgents]);

  const openSkills = useCallback((tab: 'installed' | 'catalog' | 'mcp' | 'loadouts' = 'catalog', worker: string | null = null) => {
    setSkillsTab({ tab, worker });
    setUi({ view: 'skills' });
  }, [setUi]);

  const runCommand = useCallback((cmd: MenuCommand) => {
    if (cmd === 'open-repository') void openRepository();
    else if (cmd === 'try-sample') void trySample();
    else if (cmd === 'new-task') setNewTaskOpen(true);
    else if (cmd === 'command-palette') setPaletteOpen(true);
    else if (cmd === 'next-decision') nextDecision();
    else if (cmd === 'show-team') setUi({ view: 'team' });
    else if (cmd === 'show-inbox') setUi({ view: 'inbox' });
    else if (cmd === 'show-studio') setUi({ view: 'studio' });
    else if (cmd === 'show-skills') openSkills();
    else if (cmd === 'show-settings') setUi({ view: 'settings' });
    else if (cmd === 'show-dashboard') setUi({ view: 'dashboard' });
    else if (cmd === 'quick-actions') setQuickOpen(true);
    else if (cmd === 'toggle-terminal') {
      if (!ui.terminalOpen && !tabs.length) openShell();
      else setUi({ terminalOpen: !ui.terminalOpen });
    } else if (cmd === 'current-diff') {
      if (ui.taskId) setUi({ view: 'task', inspectorTab: 'diff' });
      setFocusRequest({ kind: 'diff', n: Date.now() });
    } else if (cmd === 'latest-handoff') {
      const t = snap?.tasks.find((x) => x.status === 'delivered');
      if (t) {
        openTask(t.id);
        setUi({ evidenceTab: 'report' });
      }
    }
  }, [openRepository, trySample, nextDecision, setUi, ui.taskId, ui.terminalOpen, tabs.length, openShell, snap, openTask, openSkills]);

  useEffect(() => api.onMenu(runCommand), [runCommand]);

  // In the browser harness there is no native menu, so mirror the accelerators here.
  useEffect(() => {
    if (api.platform !== 'web-harness') return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      const map: Record<string, MenuCommand> = { '0': 'show-dashboard', k: 'command-palette', n: 'new-task', o: 'open-repository', j: 'next-decision', d: 'current-diff', '`': 'toggle-terminal', '1': 'show-inbox', '2': 'show-studio', '3': 'show-skills', ',': 'show-settings' };
      const cmd = e.shiftKey && k === 'h' ? 'latest-handoff' : e.shiftKey && k === 'a' ? 'quick-actions' : map[k];
      if (cmd) {
        e.preventDefault();
        runCommand(cmd);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [runCommand]);

  const projects = snap?.projects ?? [];
  const tasks = snap?.tasks ?? [];
  const selectedTask = tasks.find((t) => t.id === ui.taskId) ?? null;

  const paletteItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [
      { id: 'new', label: 'Assign task', hint: 'Ctrl+N', run: () => setNewTaskOpen(true) },
      { id: 'quick', label: 'Quick actions…', hint: 'Ctrl+Shift+A', run: () => setQuickOpen(true) },
      { id: 'job', label: 'Assign a direct job to agents…', run: () => setRun({ mode: 'job', workerIds: selectedAgents }) },
      { id: 'open', label: 'Open repository…', hint: 'Ctrl+O', run: () => void openRepository() },
      { id: 'sample', label: 'Try sample ticket', run: () => void trySample() },
      { id: 'dash', label: 'Go to Dashboard', hint: 'Ctrl+0', run: () => setUi({ view: 'dashboard' }) },
      { id: 'hire', label: 'Hire an agent…', run: () => snap && setEditAgent(newAgent(snap)) },
      { id: 'build-team', label: 'Build a team…', run: () => setTeamBuilder(true) },
      { id: 'accounts', label: 'AI accounts — sign in, add or switch accounts', run: () => setUi({ view: 'settings', settingsSection: 'accounts' }) },
      { id: 'agent-clis', label: 'Agent CLIs — install, enable, set default', run: () => setUi({ view: 'settings', settingsSection: 'agents' }) },
      { id: 'github', label: 'Sign in to GitHub', run: () => setUi({ view: 'settings', settingsSection: 'github' }) },
      { id: 'checklist', label: 'Getting started checklist', run: () => setUi({ view: 'settings', settingsSection: 'start' }) },
      { id: 'guide', label: 'Getting started guide', run: () => setOnboarding(true) },
      { id: 'inbox', label: 'Go to Inbox', hint: 'Ctrl+1', run: () => setUi({ view: 'inbox' }) },
      { id: 'studio', label: 'Go to Studio', hint: 'Ctrl+2', run: () => setUi({ view: 'studio' }) },
      { id: 'skills', label: 'Skills & MCP', hint: 'Ctrl+3', run: () => openSkills() },
      { id: 'mcp', label: 'MCP servers', run: () => openSkills('mcp') },
      { id: 'terminal', label: 'Toggle terminal', hint: 'Ctrl+`', run: () => runCommand('toggle-terminal') },
      { id: 'shell', label: 'Terminal for the current repository', run: openShell },
      { id: 'decision', label: 'Next decision', hint: 'Ctrl+J', run: nextDecision },
      { id: 'team', label: 'Agents and connections', run: () => setUi({ view: 'team' }) },
      { id: 'playbook', label: 'Repository playbook', run: () => setUi({ view: 'playbook' }) },
      { id: 'pilot', label: 'Pilot metrics', run: () => setUi({ view: 'pilot' }) },
      { id: 'settings', label: 'Settings', hint: 'Ctrl+,', run: () => setUi({ view: 'settings' }) },
    ];
    for (const a of QUICK_ACTIONS) items.push({ id: `qa-${a.id}`, label: `Quick action · ${a.title}`, hint: a.mode, run: () => pickQuick(a) });
    for (const w of snap?.workers.filter((x) => !x.archived) ?? []) items.push({ id: `agent-${w.id}`, label: `Agent · ${w.name}`, hint: 'edit', run: () => setEditAgent(w) });
    for (const p of snap?.projects ?? []) {
      items.push({ id: `repo-${p.id}`, label: `Repository · ${p.name}`, run: () => setUi({ view: 'repo', projectId: p.id }) });
      items.push({ id: `rterm-${p.id}`, label: `Terminal · ${p.name}`, run: () => openProjectTerminal(p.id) });
      items.push({ id: `rrm-${p.id}`, label: `Remove repository · ${p.name}…`, run: () => setRemoveRepo(p.id) });
    }
    if (selectedTask?.branch) items.push({ id: 'copy-branch', label: `Copy branch name · ${selectedTask.branch}`, run: () => void api.copyText(selectedTask.branch!) });
    if (selectedTask?.worktree) items.push({ id: 'copy-wt', label: 'Copy worktree path', run: () => void api.copyText(selectedTask.worktree!) });
    for (const t of tasks) items.push({ id: `task-${t.id}`, label: t.title, hint: t.status.replace('_', ' '), run: () => openTask(t.id) });
    for (const j of snap?.jobs ?? []) items.push({ id: `job-${j.id}`, label: `${j.workerName} · ${j.title}`, hint: `job ${j.status}`, run: () => openJobTerminal(j) });
    return items;
  }, [tasks, snap, selectedTask, selectedAgents, openRepository, trySample, nextDecision, setUi, openTask, openSkills, runCommand, openShell, pickQuick, openProjectTerminal, openJobTerminal]);

  // Sidebar resize
  const dragging = useRef(false);
  useEffect(() => {
    const move = (e: MouseEvent) => {
      if (dragging.current) setUiRaw((u) => ({ ...u, sidebarWidth: Math.max(200, Math.min(420, e.clientX)) }));
    };
    const up = () => {
      if (dragging.current) {
        dragging.current = false;
        setUiRaw((u) => {
          void api.saveUiState({ sidebarWidth: u.sidebarWidth });
          return u;
        });
      }
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
  }, []);

  if (!snap) return <div className="boot"><WingSpinner size={64} label="Starting Specwing…" /></div>;

  const firstRun = projects.length === 0;
  const decisions = tasks.filter((t) => t.status === 'awaiting_decision' || t.status === 'blocked' || t.status === 'interrupted').length;
  const busyAgents = new Set(snap.activity.filter((a) => a.state !== 'waiting').map((a) => a.workerId));
  const runningJobs = snap.jobs.filter((j) => j.status === 'running').length;
  const crumb = ui.view === 'task' && selectedTask ? selectedTask.title : VIEW_TITLE[ui.view];
  const winControls = api.platform === 'win32' || api.platform === 'linux';

  const nav: [UiState['view'], string, string, number | null, string?][] = [
    ['dashboard', 'chart', 'Dashboard', null],
    ['inbox', 'inbox', 'Inbox', decisions || null, 'amber'],
    ['studio', 'studio', 'Studio', busyAgents.size || null, 'cobalt'],
    ['team', 'team', 'Agents', null],
    ['skills', 'sparkle', 'Skills & MCP', installedSkills.size || null],
    ['playbook', 'book', 'Playbook', null],
    ['pilot', 'flask', 'Pilot', null],
  ];

  return (
    <div className={`app density-${ui.density} ${ui.terminalOpen ? 'with-term' : ''}`} style={{ gridTemplateColumns: `${ui.sidebarWidth}px 4px 1fr` }}>
      <header className={`topbar ${winControls ? 'win' : ''} ${api.platform === 'darwin' ? 'mac' : ''}`}>
        <div className="tb-brand"><Wing size={22} /> <span>Specwing</span></div>
        <div className="tb-crumb ellipsis"><span className="muted">/</span> {crumb}</div>
        <button className="tb-search" onClick={() => setPaletteOpen(true)}>
          <Icon name="search" size={14} /> <span>Search tasks, agents, actions…</span> <kbd>Ctrl K</kbd>
        </button>
        <div className="tb-actions">
          <button className="tb-btn" title="Quick actions (Ctrl+Shift+A)" onClick={() => setQuickOpen(true)}><Icon name="bolt" size={15} /> <span>Quick actions</span></button>
          <button className={`tb-btn ${ui.terminalOpen ? 'on' : ''}`} title="Terminal (Ctrl+`)" onClick={() => runCommand('toggle-terminal')}><Icon name="terminal" size={15} /></button>
          <button className="tb-btn" title="Getting started guide" onClick={() => setOnboarding(true)}><Icon name="question" size={15} /></button>
          <button className="tb-btn" title="Settings (Ctrl+,)" onClick={() => setUi({ view: 'settings' })}><Icon name="gear" size={15} /></button>
        </div>
      </header>

      <aside className="sidebar">
        <nav className="nav">
          {nav.map(([view, icon, label, count, tone]) => (
            <button key={view} className={ui.view === view ? 'active' : ''} onClick={() => (view === 'skills' ? openSkills() : setUi({ view }))}>
              <Icon name={icon} /> {label} {count ? <span className={`count ${tone ?? ''}`}>{count}</span> : null}
            </button>
          ))}
        </nav>
        <div className="side-agents">
          <div className="side-head"><span>Agents · {snap.workers.filter((w) => !w.archived).length}</span><button className="icon-btn" title="Build a team" onClick={() => setTeamBuilder(true)}><Icon name="plus" size={13} /></button></div>
          {!snap.workers.some((w) => !w.archived) && <button className="side-empty" onClick={() => setTeamBuilder(true)}>+ Build your team</button>}
          <div className="side-agent-row">
            {snap.workers.filter((w) => !w.archived).map((w) => (
              <button key={w.id} className={`mini-agent ${busyAgents.has(w.id) ? 'busy' : ''} ${selectedAgents.includes(w.id) ? 'sel' : ''} ${w.active ? '' : 'paused'}`}
                style={{ ['--role' as any]: ROLE_COLOR[w.role] }} title={`${w.name}${busyAgents.has(w.id) ? ' · working' : ''} — show in Studio`}
                onClick={() => selectAgent(w.id)} onDoubleClick={() => setEditAgent(w)}>
                {initials(w.name)}
              </button>
            ))}
          </div>
        </div>
        <div className="side-section">
          <div className="side-head">
            <span>Repositories</span>
            <button className="icon-btn" title="Open repository (Ctrl+O)" onClick={() => void openRepository()}>
              <Icon name="plus" size={14} />
            </button>
          </div>
          {projects.map((p) => (
            <div key={p.id} className="repo-group">
              <div className={`repo-row ${ui.projectId === p.id ? 'current' : ''} ${ui.view === 'repo' && ui.projectId === p.id ? 'active' : ''}`}>
                <button className="repo" onClick={() => setUi({ projectId: p.id, view: 'repo' })} title={p.root}>
                  <Icon name="repo" size={14} /> <span className="ellipsis">{p.name}</span>
                  {snap.jobs.some((j) => j.projectId === p.id && j.status === 'running') || tasks.some((t) => t.projectId === p.id && busyAgents.size && snap.activity.some((a) => a.refId === t.id)) ? <span className="dot pulse" /> : null}
                </button>
                <span className="repo-tools">
                  <button className="icon-btn" title="Terminal" onClick={() => openProjectTerminal(p.id)}><Icon name="terminal" size={13} /></button>
                  <button className="icon-btn" title="Remove from Specwing" onClick={() => setRemoveRepo(p.id)}><Icon name="trash" size={13} /></button>
                </span>
              </div>
              {tasks.filter((t) => t.projectId === p.id && t.status !== 'canceled').slice(0, 12).map((t) => (
                <button key={t.id} className={`side-task ${ui.taskId === t.id && ui.view === 'task' ? 'active' : ''}`} onClick={() => openTask(t.id)}>
                  <span className={`dot tone-${t.status}`} />
                  <span className="ellipsis">{t.title}</span>
                </button>
              ))}
              {snap.jobs.filter((j) => j.projectId === p.id).slice(0, 6).map((j) => (
                <button key={j.id} className="side-task job" onClick={() => openJobTerminal(j)} title={`${j.workerName} · ${j.status}`}>
                  <Icon name="bolt" size={11} className={j.status === 'running' ? 'spin-soft' : ''} />
                  <span className="ellipsis">{j.title}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="side-foot">
          <Button kind="primary" icon="plus" onClick={() => setNewTaskOpen(true)} disabled={firstRun}>Assign task</Button>
          <Button icon="bolt" onClick={() => setQuickOpen(true)} disabled={firstRun} title="Quick action (Ctrl+Shift+A)">{''}</Button>
        </div>
      </aside>
      <div className="resizer" onMouseDown={() => (dragging.current = true)} role="separator" aria-orientation="vertical" />
      <main className="main">
        {error && (
          <div className="banner banner-warn" role="alert">
            <Icon name="warn" /> <span>{error}</span>
            <button className="icon-btn" onClick={() => setError(null)} aria-label="Dismiss">
              <Icon name="x" size={14} />
            </button>
          </div>
        )}
        {ghWarn && ['inbox', 'repo', 'dashboard'].includes(ui.view) && (
          <div className="banner banner-info gh-banner" role="status">
            <Icon name="branch" /> <span><strong>{ghWarn}.</strong> Sign in to import issues as tasks and deliver pull requests.</span>
            <Button small kind="primary" onClick={() => setUi({ view: 'settings', settingsSection: 'github' })}>Connect GitHub</Button>
            <button className="icon-btn" onClick={() => setGhWarn(null)} aria-label="Dismiss"><Icon name="x" size={14} /></button>
          </div>
        )}
        {ui.view === 'settings' ? (
          <SettingsView ui={ui} setUi={setUi} snap={snap} onChange={refresh} onError={setError} onTour={() => setOnboarding(true)} onBuildTeam={() => setTeamBuilder(true)}
            onOpenRepository={() => void openRepository()} onAssign={() => (projects.length ? setNewTaskOpen(true) : void openRepository())} />
        ) : ui.view === 'skills' ? (
          <SkillsView snap={snap} onChange={async () => { await refresh(); refreshSkills(); }} onError={setError} tab={skillsTab?.tab} focusWorker={skillsTab?.worker ?? null} />
        ) : firstRun ? (
          <FirstRun onOpen={() => void openRepository()} onSample={() => void trySample()} onSkills={() => openSkills()} />
        ) : ui.view === 'dashboard' ? (
          <DashboardView snap={snap} onOpenTask={openTask} onOpenJob={(id) => { const j = snap.jobs.find((x) => x.id === id); if (j) openJobTerminal(j); }} />
        ) : ui.view === 'repo' && ui.projectId ? (
          <RepoView snap={snap} projectId={ui.projectId} onOpenTask={openTask} onOpenJob={openJobTerminal} onAssign={() => setNewTaskOpen(true)} onQuick={() => setQuickOpen(true)}
            onTerminal={() => openProjectTerminal(ui.projectId)} onRemove={() => setRemoveRepo(ui.projectId)} onError={setError} onChange={refresh} />
        ) : ui.view === 'studio' ? (
          <StudioView snap={snap} selected={selectedAgents} setSelected={setSelectedAgents} tick={termTick}
            lastLine={(id) => (logs.current.get(`worker:${id}`) ?? '').trimEnd().split('\n').pop()?.replace(/\x1b\[[0-9;]*m/g, '').slice(0, 90) ?? ''}
            onAssign={(ids) => setRun({ mode: 'job', workerIds: ids })} onOutput={openActivity} onEdit={(id) => { const w = snap.workers.find((x) => x.id === id); if (w) setEditAgent(w); }}
            onHire={() => setEditAgent(newAgent(snap))} onBuildTeam={() => setTeamBuilder(true)} onEditLoadout={(id) => openSkills('loadouts', id)} onQuickActions={() => setQuickOpen(true)} />
        ) : ui.view === 'team' ? (
          <TeamView snap={snap} onChange={refresh} onError={setError} onLoadout={(id) => openSkills('loadouts', id)} onEdit={(w) => setEditAgent(w)} onHire={() => setEditAgent(newAgent(snap))} />
        ) : ui.view === 'playbook' ? (
          <PlaybookView projects={projects} projectId={ui.projectId ?? projects[0]!.id} onError={setError} />
        ) : ui.view === 'pilot' ? (
          <PilotView onError={setError} />
        ) : ui.view === 'task' && selectedTask ? (
          <TaskView
            key={selectedTask.id}
            taskId={selectedTask.id}
            snapTask={selectedTask}
            ui={ui}
            setUi={setUi}
            eventTick={eventTick}
            logs={logs.current}
            focusRequest={focusRequest}
            onError={setError}
            onOpenTerminal={() => openTab({ kind: 'task', refId: selectedTask.id, title: selectedTask.title })}
          />
        ) : (
          <Inbox snap={snap} projectId={ui.projectId} onOpen={openTask} onAssign={() => setNewTaskOpen(true)} installed={installedSkills}
            onQuick={pickQuick} onAllQuick={() => setQuickOpen(true)} onOpenJob={openJobTerminal} onStudio={() => setUi({ view: 'studio' })} />
        )}
      </main>
      {ui.terminalOpen && (
        <TerminalDock snap={snap} tabs={tabs} active={activeTab} buffer={(id) => tabBuf.current.get(id) ?? ''} tick={termTick} projectId={ui.projectId}
          height={ui.terminalHeight} maximized={termMax} onSelect={setActiveTab} onClose={closeTab} onNewShell={openShell}
          onClear={(id) => { tabBuf.current.set(id, ''); setTermTick((n) => n + 1); }} onHide={() => setUi({ terminalOpen: false })}
          onToggleMax={() => setTermMax(!termMax)} onResize={(h) => setUiRaw((u) => ({ ...u, terminalHeight: h }))} onError={setError} />
      )}
      {newTaskOpen && (
        <NewTask
          snap={snap}
          projectId={ui.projectId ?? projects[0]?.id ?? null}
          onClose={() => setNewTaskOpen(false)}
          onAssigned={(t) => {
            setNewTaskOpen(false);
            void refresh();
            setUi({ view: 'task', taskId: t.id, projectId: t.projectId, evidenceTab: 'record' });
          }}
        />
      )}
      {quickOpen && <QuickActionsModal installed={installedSkills} onPick={pickQuick} onClose={() => setQuickOpen(false)} />}
      {run && (
        <RunDialog snap={snap} request={run} projectId={ui.projectId ?? projects[0]?.id ?? null} onClose={() => setRun(null)}
          onOpenSkills={() => { setRun(null); openSkills(); }}
          onJobs={(jobs) => {
            setRun(null);
            setSelectedAgents([]);
            void refresh();
            for (const j of jobs) openJobTerminal(j);
            if (ui.view !== 'studio' && jobs.length > 1) setUi({ view: 'studio' });
          }}
          onTask={(t) => {
            setRun(null);
            void refresh();
            setUi({ view: 'task', taskId: t.id, projectId: t.projectId, evidenceTab: 'record' });
          }} />
      )}
      {paletteOpen && <Palette items={paletteItems} onClose={() => setPaletteOpen(false)} />}
      {teamBuilder && <TeamBuilderModal snap={snap} onClose={() => setTeamBuilder(false)} onError={setError} onHired={() => { setTeamBuilder(false); void refresh(); }} />}
      {onboarding && (
        <Onboarding snap={snap} onChange={refresh} onError={setError} onOpenRepository={openRepository} onSample={trySample}
          onFinish={(goTo) => { setOnboarding(false); setUi(goTo ? { onboarded: true, view: goTo } : { onboarded: true }); }} />
      )}
      {editAgent && <AgentEditor snap={snap} worker={editAgent} onClose={() => setEditAgent(null)} onSaved={() => { setEditAgent(null); void refresh(); }} />}
      {removeRepo && (
        <RemoveRepoDialog snap={snap} projectId={removeRepo} onClose={() => setRemoveRepo(null)} onRemoved={() => {
          const gone = removeRepo;
          setRemoveRepo(null);
          setTabs((ts) => ts.filter((t) => !(t.kind === 'project' && t.refId === gone)));
          setUi({ projectId: null, view: 'inbox', taskId: null });
          void refresh();
        }} />
      )}
      <StatusBar snap={snap} runningJobs={runningJobs} busyAgents={busyAgents.size} onTerminal={() => runCommand('toggle-terminal')} onStudio={() => setUi({ view: 'studio' })} />
    </div>
  );
}

function FirstRun({ onOpen, onSample, onSkills }: { onOpen: () => void; onSample: () => void; onSkills: () => void }) {
  return (
    <div className="first-run">
      <Wing size={56} />
      <h1>From ticket to tested pull request.</h1>
      <p>Connect a repository, describe the ticket in plain language, and choose where it should end up. Specwing owns the next action until there is a change to inspect or a decision that needs you.</p>
      <div className="first-actions">
        <button className="choice" onClick={onOpen}>
          <Icon name="repo" size={22} />
          <strong>Open repository</strong>
          <span>Choose a local Git checkout. Specwing works in separate worktrees and never touches your uncommitted files.</span>
          <kbd>Ctrl+O</kbd>
        </button>
        <button className="choice" onClick={onSample}>
          <Icon name="play" size={22} />
          <strong>Try sample ticket</strong>
          <span>A small storefront with a real failing browser check, an automatic repair and Local staging. Works offline; role output is simulated.</span>
        </button>
        <button className="choice" onClick={onSkills}>
          <Icon name="sparkle" size={22} />
          <strong>Add skills</strong>
          <span>Frontend design, Playwright testing, animated shorts and more. Install once, give them to any agent.</span>
        </button>
      </div>
    </div>
  );
}

function StatusBar({ snap, runningJobs, busyAgents, onTerminal, onStudio }: { snap: Snapshot; runningJobs: number; busyAgents: number; onTerminal: () => void; onStudio: () => void }) {
  const working = snap.tasks.filter((t) => ['queued', 'reading', 'defining', 'planning', 'implementing', 'verifying', 'repairing', 'reviewing', 'delivering'].includes(t.status)).length;
  const live = snap.connections.filter((c) => c.kind !== 'fixture' && (c.probeState === 'verified_live' || c.probeState === 'installed')).length;
  return (
    <footer className="statusbar">
      <span className={working || runningJobs ? 'sb-live' : ''}>{working || runningJobs ? `${working} task${working === 1 ? '' : 's'} · ${runningJobs} job${runningJobs === 1 ? '' : 's'} running` : 'Idle'}</span>
      <span>·</span>
      <button className="sb-link" onClick={onStudio}><Icon name="agent" size={11} /> {busyAgents} of {snap.workers.filter((w) => !w.archived).length} agents busy</button>
      <span>·</span>
      <span>{live ? `${live} provider connection${live === 1 ? '' : 's'} available` : 'Demo fixture only — connect a provider on the Agents page'}</span>
      <span className="grow" />
      <button className="sb-link" onClick={onTerminal}><Icon name="terminal" size={11} /> Terminal</button>
      <span>Ctrl+K commands</span>
      {snap.tasks[0] && <StatusPill status={snap.tasks[0].status} />}
    </footer>
  );
}
