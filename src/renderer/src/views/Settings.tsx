import { useEffect, useState } from 'react';
import type { AppSettings, UiState, DeliveryTargetKind } from '../../../shared/api';
import { api, Icon, TARGET_TEXT, Wing } from '../ui';

const SHORTCUTS: [string, string][] = [
  ['Ctrl+K', 'Command palette'], ['Ctrl+N', 'Assign task'], ['Ctrl+Shift+A', 'Quick actions'], ['Ctrl+`', 'Toggle terminal'],
  ['Ctrl+1', 'Inbox'], ['Ctrl+2', 'Studio'], ['Ctrl+3', 'Skills & MCP'], ['Ctrl+Shift+T', 'Agents'], ['Ctrl+J', 'Next decision'],
  ['Ctrl+D', 'Current diff'], ['Ctrl+O', 'Open repository'], ['Ctrl+,', 'Settings'],
];

export function SettingsView({ ui, setUi }: { ui: UiState; setUi: (p: Partial<UiState>) => void }) {
  const [s, setS] = useState<AppSettings>({});
  useEffect(() => {
    void api.getAppSettings().then(setS);
  }, []);
  const save = (patch: AppSettings) => {
    const next = { ...s, ...patch };
    setS(next);
    void api.setAppSettings(patch);
  };
  return (
    <div className="settings">
      <header className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="muted">Preferences for this computer.</p>
        </div>
      </header>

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
      </section>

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

      <section className="set-group">
        <h2 className="section-title">Keyboard</h2>
        <div className="shortcuts">
          {SHORTCUTS.map(([k, l]) => <div key={k}><kbd>{k}</kbd> <span>{l}</span></div>)}
        </div>
      </section>

      <section className="set-group about">
        <Wing size={34} />
        <div>
          <strong>Specwing {api.version}</strong>
          <div className="muted small">From ticket to tested pull request. · {api.platform}</div>
        </div>
        <span className="grow" />
        <span className="muted small"><Icon name="shield" size={12} /> Provider sign-ins stay with each vendor's CLI.</span>
      </section>
    </div>
  );
}
