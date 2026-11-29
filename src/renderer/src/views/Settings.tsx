import { useEffect, useMemo, useState } from 'react';
import type { AppSettings, UiState, DeliveryTargetKind, GithubStatus, Snapshot } from '../../../shared/api';
import { api, Button, Icon, TARGET_TEXT, Wing } from '../ui';
import { AccountsPanel } from './Accounts';
import { AgentCatalog } from './AgentCatalog';
import { GithubPanel } from './GithubPanel';

const SHORTCUTS: [string, string][] = [
  ['Ctrl+K', 'Command palette'], ['Ctrl+N', 'Assign task'], ['Ctrl+Shift+A', 'Quick actions'], ['Ctrl+`', 'Toggle terminal'],
  ['Ctrl+1', 'Inbox'], ['Ctrl+2', 'Studio'], ['Ctrl+3', 'Skills & MCP'], ['Ctrl+Shift+T', 'Agents'], ['Ctrl+J', 'Next decision'],
  ['Ctrl+D', 'Current diff'], ['Ctrl+O', 'Open repository'], ['Ctrl+,', 'Settings'],
];


type SectionId = 'start' | 'agents' | 'accounts' | 'github' | 'general' | 'terminal' | 'appearance' | 'keyboard' | 'about';
const NAV: { group: string; items: { id: SectionId; label: string; icon: string; keywords: string; badge?: string }[] }[] = [
  { group: '', items: [{ id: 'start', label: 'Getting started', icon: 'check', keywords: 'onboarding checklist tour guide setup' }] },
  { group: 'AI capabilities', items: [
    { id: 'agents', label: 'Agents', icon: 'cpu', keywords: 'cli claude codex gemini copilot cursor opencode aider goose amp install default enable disable command arguments model' },
    { id: 'accounts', label: 'AI accounts', icon: 'login', keywords: 'sign in login sso api key account switch claude chatgpt google' },
  ] },
  { group: 'Set up', items: [
    { id: 'github', label: 'GitHub', icon: 'branch', keywords: 'gh issues pull requests sign in' },
    { id: 'general', label: 'General', icon: 'gear', keywords: 'notifications repair rounds done means keep awake sleep power' },
    { id: 'appearance', label: 'Appearance', icon: 'palette', keywords: 'density compact splash theme' },
  ] },
  { group: 'Workflows', items: [
    { id: 'terminal', label: 'Terminal', icon: 'terminal', keywords: 'shell powershell windows terminal cmd height' },
    { id: 'keyboard', label: 'Keyboard', icon: 'keyboard', keywords: 'shortcuts keys hotkeys' },
    { id: 'about', label: 'About', icon: 'dot', keywords: 'version' },
  ] },
];

export function SettingsView(props: {
  ui: UiState; setUi: (p: Partial<UiState>) => void; snap: Snapshot; onChange: () => Promise<void>; onError: (m: string) => void;
  onTour: () => void; onBuildTeam: () => void; onOpenRepository: () => void; onAssign: () => void;
}) {
  const { ui, setUi, snap } = props;
  const [s, setS] = useState<AppSettings>({});
  const [q, setQ] = useState('');
  const [gh, setGh] = useState<GithubStatus | null>(null);
  const section = (ui.settingsSection as SectionId) || 'start';
  useEffect(() => {
    void api.getAppSettings().then(setS);
    void api.githubStatus().then(setGh).catch(() => undefined);
  }, []);
  const save = (patch: AppSettings) => {
    const next = { ...s, ...patch };
    setS(next);
    void api.setAppSettings(patch);
  };
  const nav = useMemo(() => NAV.map((g) => ({ ...g, items: g.items.filter((i) => !q.trim() || `${i.label} ${i.keywords}`.toLowerCase().includes(q.trim().toLowerCase())) })).filter((g) => g.items.length), [q]);
  const go = (id: SectionId) => setUi({ settingsSection: id });

  const team = snap.workers.filter((w) => !w.archived);
  const realConn = snap.connections.some((c) => c.kind !== 'fixture' && (c.probeState === 'verified_live' || c.probeState === 'installed'));
  const hasGithubRemote = snap.projects.some((p) => p.remoteUrl && /github\.com/i.test(p.remoteUrl));
  const checklist: { done: boolean; label: string; detail: string; action: string; run: () => void }[] = [
    { done: realConn, label: 'Connect an AI agent', detail: 'Install or find Claude Code, Codex, Gemini or another CLI and sign in.', action: 'Connect', run: () => go('accounts') },
    { done: team.length > 0, label: 'Build your team', detail: 'Pick roles or a template. Each agent has its own permissions and skills.', action: 'Build team', run: props.onBuildTeam },
    { done: team.some((w) => w.connectionId !== 'conn_fixture'), label: 'Put agents on a real account', detail: 'Agents on the demo only simulate work.', action: 'Choose', run: () => go('accounts') },
    { done: snap.projects.length > 0, label: 'Add a repository', detail: 'Agents work in Git worktrees next to it.', action: 'Open', run: props.onOpenRepository },
    { done: !!gh?.signedIn || !hasGithubRemote, label: 'Sign in to GitHub', detail: hasGithubRemote ? 'Import issues as tasks and open pull requests.' : 'Only needed for repositories on GitHub.', action: 'Sign in', run: () => go('github') },
    { done: snap.tasks.length + snap.jobs.length > 0, label: 'Give the team its first job', detail: 'Assign a ticket or start a quick action.', action: 'Assign', run: props.onAssign },
  ];
  const doneCount = checklist.filter((c) => c.done).length;

  return (
    <div className="settings2">
      <aside className="set-nav">
        <div className="palette-input boxed small"><Icon name="search" size={13} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search settings" /></div>
        {nav.map((g) => (
          <div key={g.group || 'top'} className="set-nav-group">
            {g.group && <div className="set-nav-title">{g.group}</div>}
            {g.items.map((i) => (
              <button key={i.id} className={section === i.id ? 'active' : ''} onClick={() => go(i.id)}>
                <Icon name={i.icon} size={14} /> <span className="grow">{i.label}</span>
                {i.id === 'start' && <span className="count">{doneCount}/{checklist.length}</span>}
              </button>
            ))}
          </div>
        ))}
      </aside>
      <div className="set-body">
        {section === 'start' && (
          <>
            <header className="page-head"><div><h1>Getting started</h1><p className="muted">{doneCount === checklist.length ? 'All set. Your workspace is ready.' : `${doneCount} of ${checklist.length} done.`}</p></div><Button icon="question" onClick={props.onTour}>Replay the tour</Button></header>
            <div className="checklist">
              {checklist.map((c) => (
                <div key={c.label} className={`check-item ${c.done ? 'done' : ''}`}>
                  <span className="check-dot">{c.done ? <Icon name="check" size={13} /> : null}</span>
                  <span className="grow"><strong>{c.label}</strong><em>{c.detail}</em></span>
                  {!c.done && <Button small onClick={c.run}>{c.action}</Button>}
                </div>
              ))}
            </div>
          </>
        )}
        {section === 'agents' && (
          <>
            <header className="page-head"><div><h1>Agents</h1><p className="muted">Coding-agent CLIs on this computer. Enable the ones you use, set a default, and customize their command.</p></div></header>
            <AgentCatalog snap={snap} onChange={props.onChange} onError={props.onError} />
          </>
        )}
        {section === 'accounts' && (
          <>
            <header className="page-head"><div><h1>AI accounts</h1><p className="muted">Sign in once per vendor. Add more accounts to switch between them — each keeps its own sign-in on this computer.</p></div></header>
            <AccountsPanel snap={snap} onChange={props.onChange} onError={props.onError} />
          </>
        )}
        {section === 'github' && (
          <>
            <header className="page-head"><div><h1>GitHub</h1><p className="muted">Sign in with the GitHub CLI to turn issues into tasks and deliver pull requests. The token stays in gh's keychain.</p></div></header>
            <div className="acct-grid"><GithubPanel onError={props.onError} onStatus={setGh} /></div>
          </>
        )}
        {section === 'general' && (<><header className="page-head"><div><h1>General</h1></div></header>
      <section className="set-group">
        <h2 className="section-title">New work</h2>
        <label className="set-row">
          <span><strong>Default “Done means”</strong><em>Used when a repository supports it.</em></span>
          <select value={s.defaultTarget ?? ''} onChange={(e) => save({ defaultTarget: (e.target.value || undefined) as DeliveryTargetKind })}>
            <option value="">Choose per repository</option>
            {(['pull_request', 'staging', 'local_patch'] as DeliveryTargetKind[]).map((t) => <option key={t} value={t}>{TARGET_TEXT[t]}</option>)}
          </select>
        </label>
        <label className="set-row">
          <span><strong>Automatic repair rounds</strong><em>How many times agents may fix failing checks before handing back.</em></span>
          <input type="number" min={0} max={5} value={s.defaultRepairRounds ?? 2} onChange={(e) => save({ defaultRepairRounds: Number(e.target.value) })} />
        </label>
        <label className="set-row">
          <span><strong>Notifications</strong><em>Decisions, deliveries and finished jobs.</em></span>
          <input type="checkbox" className="toggle" checked={s.notifications !== false} onChange={(e) => save({ notifications: e.target.checked })} />
        </label>
        <div className="set-row">
          <span><strong>Keep computer awake</strong><em>On, only while agents work, or off. Closing the lid still follows this computer's power settings.</em></span>
          <div className="seg seg-sm">
            {(['on', 'agent', 'off'] as const).map((k) => <button key={k} type="button" className={(s.keepAwake ?? 'agent') === k ? 'active' : ''} onClick={() => save({ keepAwake: k })}>{k === 'on' ? 'On' : k === 'agent' ? 'Agent' : 'Off'}</button>)}
          </div>
        </div>
      </section>

        </>)}
        {section === 'terminal' && (<><header className="page-head"><div><h1>Terminal</h1></div></header>
      <section className="set-group">
        <h2 className="section-title">Terminal</h2>
        <label className="set-row">
          <span><strong>System terminal</strong><em>“Open in system terminal” uses this. Auto prefers Windows Terminal, then PowerShell.</em></span>
          <select value={s.systemTerminal ?? 'auto'} onChange={(e) => save({ systemTerminal: e.target.value as AppSettings['systemTerminal'] })}>
            <option value="auto">Auto</option>
            <option value="wt">Windows Terminal</option>
            <option value="powershell">PowerShell</option>
            <option value="cmd">Command Prompt</option>
          </select>
        </label>
        <label className="set-row">
          <span><strong>Terminal panel height</strong><em>Drag the top edge of the panel to change it.</em></span>
          <input type="range" min={160} max={600} value={ui.terminalHeight} onChange={(e) => setUi({ terminalHeight: Number(e.target.value) })} />
        </label>
      </section>

        </>)}
        {section === 'appearance' && (<><header className="page-head"><div><h1>Appearance</h1></div></header>
      <section className="set-group">
        <h2 className="section-title">Appearance</h2>
        <label className="set-row">
          <span><strong>Density</strong><em>Compact fits more rows on small screens.</em></span>
          <select value={ui.density} onChange={(e) => setUi({ density: e.target.value as UiState['density'] })}>
            <option value="comfortable">Comfortable</option>
            <option value="compact">Compact</option>
          </select>
        </label>
        <label className="set-row">
          <span><strong>Loading screen on start</strong><em>The animated Specwing splash while the coordinator starts.</em></span>
          <input type="checkbox" className="toggle" checked={ui.showSplash} onChange={(e) => setUi({ showSplash: e.target.checked })} />
        </label>
      </section>

        </>)}
        {section === 'keyboard' && (<><header className="page-head"><div><h1>Keyboard</h1></div></header>
      <section className="set-group">
        <h2 className="section-title">Keyboard</h2>
        <div className="shortcuts">
          {SHORTCUTS.map(([k, l]) => <div key={k}><kbd>{k}</kbd> <span>{l}</span></div>)}
        </div>
      </section>

        </>)}
        {section === 'about' && (<><header className="page-head"><div><h1>About</h1></div></header>
      <section className="set-group about">
        <Wing size={34} />
        <div>
          <strong>Specwing {api.version}</strong>
          <div className="muted small">From ticket to tested pull request. · {api.platform}</div>
        </div>
        <span className="grow" />
        <span className="muted small"><Icon name="shield" size={12} /> Provider sign-ins stay with each vendor's CLI.</span>
      </section>
        </>)}
      </div>
    </div>
  );
}
