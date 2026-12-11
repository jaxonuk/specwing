// Specwing Studio shell. Top bar tabs (Studio, Tasks, Pulse, Chat), the Needs you board on the right,
// a panel per team member, the hire wizard and first-run setup.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Snapshot, UiState, MenuCommand, AgentJob, LogChunk, OfficeTab } from '../../shared/api';
import type { DepartmentId } from '../../shared/roles';
import { applyCatalog } from '../../shared/office';
import { Customize } from './office/Customize';
import { api, Icon, Wing, WingSpinner, cleanError } from './ui';
import { Palette, type PaletteItem } from './views/Palette';
import { SettingsView } from './views/Settings';
import { SkillsView } from './views/Skills';
import { TaskView } from './views/TaskView';
import { TerminalDock, type TermTab } from './views/Terminal';
import { OfficeView } from './office/OfficeView';
import { NeedsBoard, needsItems } from './office/NeedsBoard';
import { ChatView, OfficeDock } from './office/Chat';
import { TasksBoard } from './office/TasksBoard';
import { Pulse } from './office/Pulse';
import { MemberPanel } from './office/MemberPanel';
import { HireWizard } from './office/HireWizard';
import { JobDrawer } from './office/JobDrawer';
import { Setup } from './office/Setup';
import './office/office.css';
import './office/studio.css';

const DEFAULT_UI: UiState = {
  projectId: null, taskId: null, view: 'studio', sidebarWidth: 248, inspectorWidth: 440, evidenceTab: 'record', inspectorTab: 'diff', drawerOpen: false, trayExplained: false,
  terminalOpen: false, terminalHeight: 260, showSplash: true, density: 'comfortable', tab: 'office', needsCollapsed: false, theme: 'light', memberId: null, memberTab: 'profile',
};

const TABS: [OfficeTab, string, string][] = [['office', 'Studio', 'studio'], ['tasks', 'Tasks', 'layout'], ['pulse', 'Pulse', 'chart'], ['chat', 'Chat', 'comment']];
type Page = null | 'customize' | 'settings' | 'skills' | 'task';

/** Apply the owner's departments, roles and use cases before anything renders from the snapshot. */
const withCatalog = (s: Snapshot) => {
  if (!s?.office) throw new Error('The background service is from an older build (no office data). Restart Specwing.');
  applyCatalog(s.office.catalog);
  return s;
};

const tid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [ui, setUiRaw] = useState<UiState>(DEFAULT_UI);
  const [page, setPage] = useState<Page>(null);
  const [error, setError] = useState<string | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [eventTick, setEventTick] = useState(0);
  const [termTick, setTermTick] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [hire, setHire] = useState<{ dept?: DepartmentId } | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [setup, setSetup] = useState(false);
  const [skillsFor, setSkillsFor] = useState<string | null>(null);
  const [tabs, setTabs] = useState<TermTab[]>([]);
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [termMax, setTermMax] = useState(false);
  const logs = useRef(new Map<string, string>());
  const tabBuf = useRef(new Map<string, string>());
  const tabsRef = useRef<TermTab[]>([]);
  tabsRef.current = tabs;
  const uiLoaded = useRef(false);

  const setUi = useCallback((patch: Partial<UiState>) => {
    setUiRaw((prev) => ({ ...prev, ...patch }));
    if (uiLoaded.current) void api.saveUiState(patch);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setSnap(withCatalog(await api.snapshot()));
    } catch (e) {
      setError(cleanError(e));
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const saved: Partial<UiState> = await api.loadUiState().catch(() => ({}));
      // 0.2 introduced the lavender daylight look: show it once, then respect the owner's own choice.
      try {
        if (!localStorage.getItem('sw-look-0.2')) {
          localStorage.setItem('sw-look-0.2', '1');
          if (saved.theme === 'dark') { saved.theme = 'light'; void api.saveUiState({ theme: 'light' }); }
        }
      } catch { /* storage unavailable: keep the saved theme */ }
      setUiRaw((u) => ({ ...u, ...saved }));
      uiLoaded.current = true;
      const s = await api.snapshot().then(withCatalog).catch((e) => { setFatal(cleanError(e)); return null; });
      if (s) {
        setSnap(s);
        if (!s.office.workspace.setupDone) setSetup(true);
      }
    })();
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 12000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = ui.theme ?? 'light';
  }, [ui.theme]);

  // Live updates: events and jobs refresh the snapshot; log chunks feed the terminals and work logs.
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
        const hit = l.termId ? l.termId === t.termId : (t.kind === 'job' && l.jobId === t.refId) || (t.kind === 'task' && !l.jobId && l.taskId === t.refId);
        if (hit) append(tabBuf.current, t.id, l.chunk);
      }
      if (!logTimer) logTimer = setTimeout(() => { logTimer = null; setTermTick((n) => n + 1); }, 150);
    });
    return () => { offEvent(); offJob(); offLog(); };
  }, [refresh]);

  // The manager answers asynchronously: poll while a reply is pending, and gently while anyone works.
  const pending = !!snap?.office.thread.some((m) => m.pending);
  const working = !!snap?.activity.length;
  useEffect(() => {
    if (!pending && !working) return;
    const t = setInterval(() => void refresh(), pending ? 700 : 4000);
    return () => clearInterval(t);
  }, [pending, working, refresh]);

  // ------------------------------------------------------------------ terminals
  const openTab = useCallback((tab: Omit<TermTab, 'id' | 'termId'>) => {
    const existing = tabsRef.current.find((t) => t.kind === tab.kind && t.refId === tab.refId);
    if (existing) setActiveTab(existing.id);
    else {
      const t: TermTab = { ...tab, id: tid('tab'), termId: tid('term') };
      const seed = tab.kind === 'job' ? logs.current.get(`job:${tab.refId}`) : tab.kind === 'task' ? logs.current.get(tab.refId) : '';
      tabBuf.current.set(t.id, seed ?? '');
      if (tab.kind === 'job' && !seed) void api.jobLog(tab.refId).then((txt) => { if (!tabBuf.current.get(t.id)) { tabBuf.current.set(t.id, txt); setTermTick((n) => n + 1); } });
      setTabs((ts) => [...ts, t]);
      setActiveTab(t.id);
    }
    setUi({ terminalOpen: true });
  }, [setUi]);
  const projectId = ui.projectId && snap?.projects.some((p) => p.id === ui.projectId) ? ui.projectId : snap?.projects[0]?.id ?? null;
  const openShell = useCallback(() => {
    const p = snap?.projects.find((x) => x.id === projectId);
    if (!p) return setError('Open or create a workspace folder first.');
    openTab({ kind: 'project', refId: p.id, title: p.name });
  }, [snap, projectId, openTab]);
  const openJobTerminal = useCallback((j: AgentJob) => openTab({ kind: 'job', refId: j.id, title: `${j.workerName} · ${j.title}` }), [openTab]);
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
    setUi({ taskId });
    setPage('task');
  }, [setUi]);
  const openJob = useCallback((j: AgentJob | string) => setJobId(typeof j === 'string' ? j : j.id), []);
  const selectMember = useCallback((workerId: string) => setUi({ memberId: workerId }), [setUi]);
  const go = useCallback((tab: OfficeTab) => { setPage(null); setUi({ tab }); }, [setUi]);
  const openSkills = useCallback((workerId: string | null = null) => { setSkillsFor(workerId); setPage('skills'); }, []);

  const openRepository = useCallback(async () => {
    try {
      const r = await api.chooseRepository();
      if (r) {
        await refresh();
        setUi({ projectId: r.project.id });
        if (r.dirty) setError(`${r.project.name} has unsaved changes. The team works on separate copies and will not touch them.`);
      }
    } catch (e) {
      setError(cleanError(e));
    }
  }, [refresh, setUi]);

  const runCommand = useCallback((cmd: MenuCommand) => {
    if (cmd === 'open-repository') void openRepository();
    else if (cmd === 'try-sample') void api.trySample().then(refresh);
    else if (cmd === 'command-palette') setPaletteOpen(true);
    else if (cmd === 'show-studio' || cmd === 'show-team') go('office');
    else if (cmd === 'show-inbox' || cmd === 'next-decision') { go('tasks'); setUi({ needsCollapsed: false }); }
    else if (cmd === 'show-dashboard') go('pulse');
    else if (cmd === 'new-task' || cmd === 'quick-actions') go('chat');
    else if (cmd === 'show-skills') openSkills();
    else if (cmd === 'show-settings') setPage('settings');
    else if (cmd === 'toggle-terminal') {
      if (!ui.terminalOpen && !tabs.length) openShell();
      else setUi({ terminalOpen: !ui.terminalOpen });
    }
  }, [openRepository, refresh, go, setUi, openSkills, ui.terminalOpen, tabs.length, openShell]);
  useEffect(() => api.onMenu(runCommand), [runCommand]);
  useEffect(() => api.onOpenTask((id) => (id.startsWith('job_') ? openJob(id) : id.startsWith('msg_') ? go('chat') : openTask(id))), [openJob, openTask, go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (jobId) setJobId(null);
        else if (ui.memberId) setUi({ memberId: null });
        else if (page) setPage(null);
        return;
      }
      if (api.platform !== 'web-harness' || !(e.ctrlKey || e.metaKey)) return;
      const map: Record<string, MenuCommand> = { k: 'command-palette', '1': 'show-studio', '2': 'show-inbox', '3': 'show-dashboard', '4': 'new-task', ',': 'show-settings', '`': 'toggle-terminal' };
      const cmd = map[e.key.toLowerCase()];
      if (cmd) { e.preventDefault(); runCommand(cmd); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [runCommand, jobId, ui.memberId, page, setUi]);

  const lastLine = useCallback((id: string) => (logs.current.get(`worker:${id}`) ?? '').replace(/\x1b\[[0-9;]*m/g, '').trimEnd().split('\n').pop()?.replace(/^(\[simulated\]|[●▸↳✓!])\s*/, '').slice(0, 80) ?? '', []);

  const paletteItems = useMemo<PaletteItem[]>(() => {
    if (!snap) return [];
    const items: PaletteItem[] = [
      ...TABS.map(([t, label]) => ({ id: `tab-${t}`, label: `Go to ${label}`, run: () => go(t) })),
      { id: 'hire', label: 'Hire a team member…', run: () => setHire({}) },
      { id: 'setup', label: 'Workspace setup…', run: () => setSetup(true) },
      { id: 'open', label: 'Use a folder I already have…', run: () => void openRepository() },
      { id: 'customize', label: 'Customize studio — use cases, departments, roles', run: () => setPage('customize') },
      { id: 'settings', label: 'Settings', run: () => setPage('settings') },
      { id: 'accounts', label: 'AI accounts — sign in or switch', run: () => { setUi({ settingsSection: 'accounts' }); setPage('settings'); } },
      { id: 'skills', label: 'Skills and tools', run: () => openSkills() },
      { id: 'terminal', label: 'Toggle terminal', run: () => runCommand('toggle-terminal') },
      { id: 'theme', label: `Switch to ${ui.theme === 'dark' ? 'light' : 'dark'} mode`, run: () => setUi({ theme: ui.theme === 'dark' ? 'light' : 'dark' }) },
    ];
    for (const w of snap.workers.filter((x) => !x.archived)) items.push({ id: `m-${w.id}`, label: `Member · ${w.name}`, run: () => selectMember(w.id) });
    for (const j of snap.jobs) items.push({ id: `j-${j.id}`, label: `${j.workerName} · ${j.title}`, hint: j.status, run: () => openJob(j) });
    for (const t of snap.tasks) items.push({ id: `t-${t.id}`, label: t.title, hint: t.status.replace('_', ' '), run: () => openTask(t.id) });
    for (const p of snap.projects) items.push({ id: `p-${p.id}`, label: `Folder · ${p.name}`, hint: p.id === projectId ? 'current' : '', run: () => setUi({ projectId: p.id }) });
    return items;
  }, [snap, go, openRepository, setUi, openSkills, runCommand, ui.theme, selectMember, openJob, openTask, projectId]);

  if (!snap) {
    if (fatal || slow) {
      return (
        <div className="crash">
          <h1>{fatal ? 'Specwing Studio could not start' : 'Still starting…'}</h1>
          <p>{fatal ?? 'The background service has not answered yet. If this does not change, quit Specwing completely (stop pnpm dev if it is running) and start it again.'}</p>
          <div><button className="btn btn-primary" onClick={() => location.reload()}>Try again</button></div>
        </div>
      );
    }
    return <div className="boot"><WingSpinner size={64} label="Opening the studio…" /></div>;
  }
  if (setup) return <Setup snap={snap} onChange={refresh} onError={setError} onDone={() => { setSetup(false); void refresh(); }} onOpenRepository={openRepository} />;

  const tab = ui.tab ?? 'office';
  const needs = needsItems(snap);
  const urgent = needs.filter((n) => n.kind !== 'review').length;
  const manager = snap.workers.find((w) => w.id === snap.office.managerId);
  const busyCount = new Set(snap.activity.filter((a) => a.state !== 'waiting').map((a) => a.workerId)).size;
  const selectedTask = snap.tasks.find((t) => t.id === ui.taskId) ?? null;
  const winControls = api.platform === 'win32' || api.platform === 'linux';
  const counts: Partial<Record<OfficeTab, number>> = { office: busyCount, tasks: snap.jobs.filter((j) => j.status === 'running').length + snap.tasks.filter((t) => !['delivered', 'failed', 'canceled'].includes(t.status)).length };

  return (
    <div className={`shell ${ui.terminalOpen ? 'with-term' : ''}`}>
      <header className={`bar ${winControls ? 'win' : ''} ${api.platform === 'darwin' ? 'mac' : ''}`}>
        <button className="bar-brand" onClick={() => setSetup(true)} title="Workspace setup">
          <Wing size={22} />
          <span className="bar-ws"><strong>Specwing Studio</strong>{snap.office.workspace.name && <em>{snap.office.workspace.name}</em>}</span>
        </button>
        <nav className="bar-tabs" role="tablist" aria-label="Views">
          {TABS.map(([id, label, icon]) => (
            <button key={id} role="tab" aria-selected={!page && tab === id} className={!page && tab === id ? 'on' : ''} onClick={() => go(id)}>
              <Icon name={icon} size={15} /> {label}{counts[id] ? <span className="tab-n">{counts[id]}</span> : null}
            </button>
          ))}
        </nav>
        <span className="grow" />
        <button className="bar-search" onClick={() => setPaletteOpen(true)}><Icon name="search" size={14} /> <span>Find anything</span> <kbd>Ctrl K</kbd></button>
        {tab !== 'office' || page ? <button className="bar-pill" onClick={() => setHire({})}><Icon name="plus" size={13} /> Hire</button> : null}
        <button className="bar-btn" title={ui.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} aria-label={ui.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setUi({ theme: ui.theme === 'dark' ? 'light' : 'dark' })}><Icon name={ui.theme === 'dark' ? 'sun' : 'moon'} size={15} /></button>
        <button className={`bar-btn ${ui.terminalOpen ? 'on' : ''}`} title="Terminal" onClick={() => runCommand('toggle-terminal')}><Icon name="terminal" size={15} /></button>
        <button className={`bar-btn ${page === 'customize' ? 'on' : ''}`} title="Customize studio" onClick={() => setPage(page === 'customize' ? null : 'customize')}><Icon name="palette" size={15} /></button>
        <button className={`bar-btn ${page === 'settings' || page === 'skills' ? 'on' : ''}`} title="Settings" onClick={() => setPage(page === 'settings' ? null : 'settings')}><Icon name="gear" size={15} /></button>
        <button className={`bar-needs ${urgent ? 'hot' : ''}`} title={ui.needsCollapsed ? 'Show the Needs you board' : 'Hide the Needs you board'}
          onClick={() => { if (page) setPage(null); setUi({ needsCollapsed: page ? false : !ui.needsCollapsed }); }}>
          <i /> Needs you <b>{needs.length}</b>
        </button>
      </header>

      <main className="stage">
        {error && (
          <div className="banner banner-warn" role="alert">
            <Icon name="warn" /> <span>{error}</span>
            <button className="icon-btn" onClick={() => setError(null)} aria-label="Dismiss"><Icon name="x" size={14} /></button>
          </div>
        )}
        {page === 'customize' || page === 'settings' || page === 'skills' ? (
          <div className="page">
            <nav className="page-tabs">
              <button className={page === 'customize' ? 'on' : ''} onClick={() => setPage('customize')}>Customize studio</button>
              <button className={page === 'settings' ? 'on' : ''} onClick={() => setPage('settings')}>Settings</button>
              <button className={page === 'skills' ? 'on' : ''} onClick={() => setPage('skills')}>Skills and tools</button>
              <span className="grow" />
              <button className="icon-btn" onClick={() => setPage(null)} aria-label="Close"><Icon name="x" size={15} /></button>
            </nav>
            <div className="page-body">
              {page === 'customize' ? (
                <Customize snap={snap} onChange={refresh} onError={setError} />
              ) : page === 'settings' ? (
                <SettingsView ui={ui} setUi={setUi} snap={snap} onChange={refresh} onError={setError} onTour={() => setSetup(true)} onBuildTeam={() => setHire({})}
                  onOpenRepository={() => void openRepository()} onAssign={() => go('chat')} />
              ) : (
                <SkillsView snap={snap} onChange={refresh} onError={setError} tab={skillsFor ? 'loadouts' : 'catalog'} focusWorker={skillsFor} />
              )}
            </div>
          </div>
        ) : page === 'task' && selectedTask ? (
          <div className="page">
            <nav className="page-tabs">
              <button className="on">{selectedTask.title}</button>
              <span className="grow" />
              <button className="icon-btn" onClick={() => setPage(null)} aria-label="Close"><Icon name="x" size={15} /></button>
            </nav>
            <div className="page-body task-page">
              <TaskView key={selectedTask.id} taskId={selectedTask.id} snapTask={selectedTask} ui={ui} setUi={setUi} eventTick={eventTick} logs={logs.current} focusRequest={null}
                onError={setError} onOpenTerminal={() => openTab({ kind: 'task', refId: selectedTask.id, title: selectedTask.title })} />
            </div>
          </div>
        ) : tab === 'office' ? (
          <OfficeView snap={snap} theme={ui.theme ?? 'light'} selected={ui.memberId ?? null} onSelect={selectMember} onHire={(dept) => setHire({ dept })} lastLine={lastLine} tick={termTick}>
            <OfficeDock snap={snap} onHire={() => setHire({})} projectId={projectId} setProjectId={(id) => setUi({ projectId: id })} onOpenChat={() => go('chat')} onOpenJob={openJob} onError={setError} />
          </OfficeView>
        ) : tab === 'tasks' ? (
          <TasksBoard snap={snap} onOpenJob={openJob} onOpenTask={openTask} />
        ) : tab === 'pulse' ? (
          <Pulse snap={snap} onOpenJob={openJob} onOpenTask={openTask} />
        ) : (
          <ChatView snap={snap} projectId={projectId} setProjectId={(id) => setUi({ projectId: id })} onOpenJob={openJob} onError={setError} />
        )}
      </main>

      {!page && (
        <NeedsBoard snap={snap} collapsed={!!ui.needsCollapsed} onToggle={() => setUi({ needsCollapsed: !ui.needsCollapsed })} onOpenTask={openTask} onOpenJob={openJob}
          onChange={refresh} onError={setError} managerName={manager?.name ?? 'Your manager'} />
      )}
      {ui.memberId && snap.workers.some((w) => w.id === ui.memberId && !w.archived) && (
        <MemberPanel snap={snap} workerId={ui.memberId} tab={ui.memberTab ?? 'profile'} setTab={(t) => setUi({ memberTab: t })} onClose={() => setUi({ memberId: null })}
          onChange={refresh} onError={setError} onOpenJob={openJob} onOpenTerminal={openJobTerminal} onSkills={(id) => openSkills(id)}
          log={(id) => logs.current.get(`worker:${id}`) ?? ''} tick={termTick} projectId={projectId} />
      )}
      {ui.terminalOpen && (
        <TerminalDock snap={snap} tabs={tabs} active={activeTab} buffer={(id) => tabBuf.current.get(id) ?? ''} tick={termTick} projectId={projectId}
          height={ui.terminalHeight} maximized={termMax} onSelect={setActiveTab} onClose={closeTab} onNewShell={openShell}
          onClear={(id) => { tabBuf.current.set(id, ''); setTermTick((n) => n + 1); }} onHide={() => setUi({ terminalOpen: false })}
          onToggleMax={() => setTermMax(!termMax)} onResize={(h) => setUiRaw((u) => ({ ...u, terminalHeight: h }))} onError={setError} />
      )}
      {jobId && (
        <JobDrawer snap={snap} jobId={jobId} log={logs.current.get(`job:${jobId}`) ?? ''} tick={termTick} onClose={() => setJobId(null)} onTerminal={openJobTerminal} onChange={refresh} onError={setError} />
      )}
      {hire && <HireWizard snap={snap} dept={hire.dept} onClose={() => setHire(null)} onError={setError} onHired={(id) => { setHire(null); void refresh().then(() => setUi({ memberId: id, memberTab: 'profile' })); }} />}
      {paletteOpen && <Palette items={paletteItems} onClose={() => setPaletteOpen(false)} />}
      {needs.length > 0 && ui.needsCollapsed && <span className="sr-only" role="status">{needs.length} items need you</span>}
    </div>
  );
}
