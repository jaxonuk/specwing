import { useCallback, useEffect, useState } from 'react';
import type { AgentCliEntry, Snapshot } from '../../../shared/api';
import { api, Button, Icon, cleanError } from '../ui';

/** Settings → Agents: every coding-agent CLI Specwing knows, what is installed here, which are enabled and the default. */
export function AgentCatalog({ snap, onChange, onError }: { snap: Snapshot; onChange: () => Promise<void>; onError: (m: string) => void }) {
  const [list, setList] = useState<AgentCliEntry[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [args, setArgs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [installing, setInstalling] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const l = await api.agentCatalog();
      setList(l);
      setArgs(Object.fromEntries(l.map((x) => [x.id, x.args])));
    } catch (e) {
      onError(cleanError(e));
    } finally {
      setBusy(false);
    }
  }, [onError]);
  useEffect(() => {
    void load();
  }, [load]);

  // While an install runs in a terminal, re-check every few seconds.
  useEffect(() => {
    if (!installing) return;
    const started = Date.now();
    const t = setInterval(async () => {
      const l = await api.agentCatalog().catch(() => null);
      if (l) setList(l);
      if (l?.find((x) => x.id === installing)?.installed || Date.now() - started > 10 * 60_000) {
        setInstalling(null);
        if (l?.find((x) => x.id === installing)?.installed) await api.setAgentEnabled(installing, true).then(setList).then(onChange).catch(() => undefined);
      }
    }, 4000);
    return () => clearInterval(t);
  }, [installing, onChange]);

  const act = async (fn: () => Promise<AgentCliEntry[]>) => {
    try {
      setList(await fn());
      await onChange();
    } catch (e) {
      onError(cleanError(e));
    }
  };

  if (!list) return <div className="muted small">Looking for agent CLIs on this computer…</div>;
  const installed = list.filter((x) => x.installed);
  const available = list.filter((x) => !x.installed);

  const row = (a: AgentCliEntry) => (
    <div key={a.id} className={`cat-row ${open === a.id ? 'open' : ''}`} style={{ ['--tint' as any]: a.tint }}>
      <div className="cat-main">
        <span className="cat-mark">{a.name.slice(0, 1)}</span>
        <div className="cat-name">
          <strong>{a.name} {a.isDefault && <span className="badge">Default</span>}</strong>
          <code className="ellipsis" title={a.display}>{a.display}{a.args ? ` ${a.args}` : ''}</code>
        </div>
        <div className="seg seg-sm" role="radiogroup" aria-label={`${a.name} enabled`}>
          <button type="button" className={a.enabled ? 'active' : ''} onClick={() => !a.enabled && void act(() => api.setAgentEnabled(a.id, true))}>Enabled</button>
          <button type="button" className={!a.enabled ? 'active' : ''} onClick={() => a.enabled && void act(() => api.setAgentEnabled(a.id, false))}>Disabled</button>
        </div>
        <span className="cat-default">
          {a.installed && a.enabled && !a.isDefault && a.connectionId && <button className="link small" onClick={() => void act(() => api.setDefaultConnection(a.connectionId))}>Set default</button>}
          {!a.installed && a.canInstall && <Button small icon="download" disabled={installing === a.id} onClick={() => void api.installAgentCli(a.id).then((r) => (r.opened ? setInstalling(a.id) : onError(`Run this in a terminal: ${r.command}`)))}>{installing === a.id ? 'Installing…' : 'Install'}</Button>}
        </span>
        <button className="icon-btn" title="Docs and install page" onClick={() => void api.openAgentSite(a.id)}><Icon name="external" size={14} /></button>
        <button className="icon-btn" title="Details" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? null : a.id)}><Icon name="chevron" size={14} /></button>
      </div>
      {open === a.id && (
        <div className="cat-more">
          <div className="muted small">
            {a.installed ? <>Found at <code>{a.path}</code>{a.version ? ` · ${a.version}` : ''}</> : 'Not found on this computer.'}
            {' · '}{a.builtin ? 'Dedicated adapter: live progress, token usage and enforced permissions.' : 'Generic adapter: runs the CLI’s documented non-interactive mode and reads its text output.'}
            {a.agents ? ` · ${a.agents} agent${a.agents > 1 ? 's' : ''} use it.` : ''}
          </div>
          {a.note && <div className="small">{a.note}</div>}
          <form className="cat-args" onSubmit={(e) => { e.preventDefault(); void act(() => api.setAgentArgs(a.id, args[a.id] ?? '')); }}>
            <label className="field grow"><span>Extra arguments <em>added to every run, e.g. --model or a profile flag</em></span>
              <input value={args[a.id] ?? ''} onChange={(e) => setArgs({ ...args, [a.id]: e.target.value })} placeholder="--model gpt-5" spellCheck={false} />
            </label>
            <Button small type="submit" disabled={(args[a.id] ?? '') === a.args}>Save</Button>
          </form>
        </div>
      )}
    </div>
  );

  return (
    <div className="catalog">
      <div className="section-row">
        <h3>Installed <span className="badge">{installed.length} detected</span></h3>
        <Button small kind="ghost" icon="refresh" disabled={busy} onClick={() => void load()}>Refresh</Button>
      </div>
      {installed.length ? installed.map(row) : <div className="empty small">No agent CLI found yet. Install one below — Claude Code needs no Node.js.</div>}
      <div className="section-row"><h3>Available to install <span className="badge">{available.length} agents</span></h3></div>
      {available.map(row)}
      <p className="muted small">
        Default: {snap.connections.find((c) => c.id === snap.defaultConnection)?.label ?? 'none — new agents use the demo until you pick one'}.
        New hires and team templates use the default CLI. Disabled CLIs disappear from pickers; agents already on them keep working.
      </p>
    </div>
  );
}
