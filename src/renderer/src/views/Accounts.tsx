import { useCallback, useEffect, useRef, useState } from 'react';
import type { Account, LoginSession, ManagedAccount, ProviderConnection, Snapshot } from '../../../shared/api';
import { api, Button, Icon, cleanError } from '../ui';

const PROBE_TEXT: Record<string, string> = {
  installed: 'Installed', authentication_required: 'Authentication required', verified_live: 'Verified by live call', rate_limited: 'Rate limited',
  unverified: 'Unverified in this environment', not_installed: 'Not installed',
};

const STATE_TEXT: Record<Account['state'], string> = {
  signed_in: 'Connected', api_key: 'Connected · API key', signed_out: 'Not signed in', not_installed: 'Not installed', unknown: 'Installed',
};

const VENDOR: Record<string, { name: string; maker: string; tint: string; plan: string; order: number }> = {
  claude: { name: 'Claude Code', maker: 'Anthropic', tint: '#d97757', plan: 'Claude Pro / Max / Team, or company SSO', order: 0 },
  codex: { name: 'Codex', maker: 'OpenAI', tint: '#10a37f', plan: 'ChatGPT Plus / Pro / Business', order: 1 },
  gemini: { name: 'Gemini CLI', maker: 'Google', tint: '#4285f4', plan: 'Google account or Gemini API key', order: 2 },
  antigravity: { name: 'Antigravity', maker: 'Google', tint: '#8e75ff', plan: 'Google account', order: 3 },
};

const connected = (a?: Account) => !!a && (a.state === 'signed_in' || a.state === 'api_key');

/**
 * One card per AI vendor: Install → Sign in → (optionally) move agents onto it.
 * Sign-in runs the vendor's own CLI login; for Codex and Claude it happens inside Specwing and the browser opens by itself.
 */
export function AccountsPanel({ snap, onChange, onError, compact }: { snap: Snapshot; onChange: () => Promise<void>; onError: (m: string) => void; compact?: boolean }) {
  const [accounts, setAccounts] = useState<Record<string, Account>>({});
  const [sessions, setSessions] = useState<Record<string, LoginSession>>({});
  const [waiting, setWaiting] = useState<Record<string, string>>({}); // terminal sign-in or install in progress
  const [keyFor, setKeyFor] = useState<string | null>(null);
  const [keyText, setKeyText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [more, setMore] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const timers = useRef(new Map<string, number>());

  const setAcct = (a: Account) => setAccounts((x) => ({ ...x, [a.connectionId]: a }));
  const scan = useCallback(async (probe: boolean) => {
    setScanning(true);
    try {
      const all = await api.accountStatuses(probe);
      setAccounts(Object.fromEntries(all.map((a) => [a.connectionId, a])));
      if (probe) await onChange();
    } catch (e) {
      onError(cleanError(e));
    } finally {
      setScanning(false);
    }
  }, [onChange, onError]);

  useEffect(() => {
    void scan(true);
    const t = timers.current;
    return () => t.forEach((h) => clearInterval(h));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const stop = (id: string) => {
    const h = timers.current.get(id);
    if (h) clearInterval(h);
    timers.current.delete(id);
    setWaiting(({ [id]: _w, ...rest }) => rest);
  };
  const every = (id: string, ms: number, fn: () => Promise<boolean>, limitMs = 5 * 60_000) => {
    stop(id);
    const started = Date.now();
    const h = window.setInterval(async () => {
      if ((await fn().catch(() => false)) || Date.now() - started > limitMs) stop(id);
    }, ms);
    timers.current.set(id, h);
  };

  const finishConnected = async (id: string) => {
    await api.probeConnection(id, false).catch(() => undefined);
    setAcct(await api.accountStatus(id));
    await onChange();
  };

  const watchAccount = (c: ProviderConnection, hint: string) => {
    setWaiting((x) => ({ ...x, [c.id]: hint }));
    every(c.id, 3000, async () => {
      const a = await api.accountStatus(c.id);
      setAcct(a);
      if (connected(a)) {
        await finishConnected(c.id);
        return true;
      }
      return false;
    });
  };

  const signIn = async (c: ProviderConnection, option?: string) => {
    setMore(null);
    try {
      const r = await api.signIn(c.id, option ?? null);
      if (r.mode === 'terminal') {
        if (!r.opened) return onError(`Could not open a terminal. Run this yourself, then press Re-scan: ${r.command}`);
        return watchAccount(c, `Finish in the terminal window. ${r.hint}`);
      }
      if (r.session) setSessions((x) => ({ ...x, [c.id]: r.session! }));
      every(c.id, 1500, async () => {
        const s = await api.loginSession(c.id);
        if (!s) return true;
        setSessions((x) => ({ ...x, [c.id]: s }));
        if (s.status === 'running') {
          const a = await api.accountStatus(c.id).catch(() => null);
          if (a && connected(a) && Date.now() - Date.parse(s.startedAt) > 4000) setAcct(a);
          return false;
        }
        if (s.status === 'done') await finishConnected(c.id);
        if (s.status === 'needs_terminal') {
          setSessions(({ [c.id]: _s, ...rest }) => rest);
          void signIn(c, 'terminal');
        }
        return true;
      }, 11 * 60_000);
    } catch (e) {
      onError(cleanError(e));
    }
  };

  const cancel = async (id: string) => {
    stop(id);
    await api.cancelLogin(id).catch(() => undefined);
    setSessions(({ [id]: _s, ...rest }) => rest);
  };

  const install = async (c: ProviderConnection) => {
    try {
      const r = await api.installCli(c.id);
      if (!r.opened) return onError(`Could not open a terminal. Run this yourself, then press Re-scan: ${r.command}`);
      setWaiting((x) => ({ ...x, [c.id]: 'Installing in the terminal window. Specwing picks it up when it finishes.' }));
      every(c.id, 4000, async () => {
        const all = await api.accountStatuses(true);
        const a = all.find((x) => x.connectionId === c.id);
        if (a) setAcct(a);
        if (a && a.state !== 'not_installed') {
          await onChange();
          return true;
        }
        return false;
      }, 10 * 60_000);
    } catch (e) {
      onError(cleanError(e));
    }
  };

  const act = async (id: string, fn: () => Promise<Account>) => {
    setBusy(id);
    try {
      setAcct(await fn());
      await onChange();
    } catch (e) {
      onError(cleanError(e));
    } finally {
      setBusy(null);
    }
  };

  const probe = async (c: ProviderConnection, live: boolean) => {
    if (live && !confirm(`A live call sends one short prompt ("Reply with the single word: ready") to ${c.label} using your sign-in. Continue?`)) return;
    setBusy(c.id);
    try {
      await api.probeConnection(c.id, live);
      await onChange();
      setAcct(await api.accountStatus(c.id));
    } catch (e) {
      onError(cleanError(e));
    } finally {
      setBusy(null);
    }
  };

  const moveAgents = async (c: ProviderConnection, scope: 'fixture' | 'all') => {
    try {
      const r = await api.useConnection(c.id, scope);
      await onChange();
      setAcct(await api.accountStatus(c.id));
      if (!r.moved) onError('No agents needed moving.');
    } catch (e) {
      onError(cleanError(e));
    }
  };

  const vendors = snap.connections.filter((c) => c.kind !== 'fixture').sort((a, b) => (VENDOR[a.kind]?.order ?? 9) - (VENDOR[b.kind]?.order ?? 9));
  const onFixture = snap.workers.filter((w) => !w.archived && w.connectionId === 'conn_fixture').length;
  const nConnected = vendors.filter((c) => connected(accounts[c.id])).length;

  return (
    <section className={`accounts ${compact ? 'compact' : ''}`}>
      {!compact && (
        <div className="section-row">
          <div>
            <h2 className="section-title">AI accounts</h2>
            <p className="muted small">
              Connect the AI plans you already have. Specwing runs each vendor's own app and its own sign-in — it never sees your password or tokens.
              {' '}{nConnected ? `${nConnected} connected.` : 'Start with one; every agent can use it.'}
            </p>
          </div>
          <Button small icon="refresh" disabled={scanning} onClick={() => void scan(true)}>{scanning ? 'Scanning…' : 'Re-scan this computer'}</Button>
        </div>
      )}
      <div className="acct-grid">
        {vendors.map((c) => {
          const a = accounts[c.id];
          const v = VENDOR[c.kind] ?? { name: c.label, maker: 'Agent CLI', tint: '#888', plan: 'your account with this tool', order: 9 };
          const ok = connected(a);
          const sess = sessions[c.id];
          const wait = waiting[c.id];
          const primary = a?.logins[0];
          return (
            <div key={c.id} className={`acct ${ok ? 'ok' : ''}`} style={{ ['--tint' as any]: v.tint }}>
              <div className="acct-head">
                <span className="acct-mark">{v.name.slice(0, 1)}</span>
                <div className="grow">
                  <strong>{v.name}</strong>
                  <div className="muted small">{v.maker}{c.version ? ` · ${c.version.replace(/^[^0-9]*/, '').slice(0, 24)}` : ''}</div>
                </div>
                <span className={`acct-state st-${a?.state ?? 'unknown'}`}>{a ? STATE_TEXT[a.state] : scanning ? 'Scanning…' : '…'}</span>
              </div>

              {/* step indicator: install → sign in → ready */}
              <ol className="acct-steps" aria-label="Setup steps">
                <li className={a && a.state !== 'not_installed' ? 'done' : 'now'}>Install</li>
                <li className={ok ? 'done' : a && a.state !== 'not_installed' ? 'now' : ''}>Sign in</li>
                <li className={ok && a!.agents > 0 ? 'done' : ok ? 'now' : ''}>Use</li>
              </ol>

              {ok ? (
                <div className="acct-who"><Icon name="agent" size={13} /> <span className="ellipsis">{a!.account ?? 'Signed in'}</span>{a!.method && <span className="muted small"> · {a!.method}</span>}</div>
              ) : (
                <p className="small muted">{a?.state === 'not_installed' ? `${a.install?.note ?? ''} Works with: ${v.plan}.` : a?.state === 'unknown' ? `Works with: ${v.plan}. ${a.detail}` : `Works with: ${v.plan}.`}</p>
              )}

              {a?.multiAccount && a.state !== 'not_installed' && !compact && (
                <ManagedAccounts connectionId={c.id} onError={onError} onChanged={() => void api.accountStatus(c.id).then(setAcct).then(onChange)} />
              )}
              {sess && sess.status === 'running' && (
                <div className="acct-live" role="status">
                  <div className="acct-live-head"><span className="spin-dot" /> <strong>{sess.code ? 'Enter this code in your browser' : 'Approve the sign-in in your browser'}</strong></div>
                  {sess.code && <div className="acct-code" onClick={() => void api.copyText(sess.code!)} title="Click to copy">{sess.code}</div>}
                  <div className="acct-actions">
                    {sess.url && <Button small icon="external" onClick={() => void api.openLoginPage(c.id)}>Open sign-in page</Button>}
                    <Button small kind="ghost" onClick={() => void cancel(c.id)}>Cancel</Button>
                    <button className="link small" onClick={() => { void cancel(c.id).then(() => signIn(c, 'terminal')); }}>Use a terminal instead</button>
                  </div>
                </div>
              )}
              {sess && sess.status === 'failed' && (
                <div className="banner banner-warn small"><Icon name="warn" size={13} /> <span>{sess.error ?? 'Sign-in failed.'}</span>
                  <button className="link small" onClick={() => void signIn(c, 'terminal')}>Try in a terminal</button></div>
              )}
              {wait && (
                <div className="banner banner-info small" role="status">
                  <span className="spin-dot" /> <span>{wait}</span>
                  <button className="link small" onClick={() => stop(c.id)}>Stop waiting</button>
                </div>
              )}

              <div className="acct-actions">
                {a?.state === 'not_installed' && a.install && <Button small kind="primary" icon="download" disabled={!!wait} onClick={() => void install(c)}>{a.install.label}</Button>}
                {a?.state === 'not_installed' && <Button small kind="ghost" icon="folder" onClick={() => void api.chooseExecutable(c.id).then(onChange).then(() => scan(false))}>Already installed? Locate…</Button>}
                {a?.canSignIn && !ok && primary && !(sess?.status === 'running') && (
                  <Button small kind="primary" icon="login" disabled={!!wait} onClick={() => void signIn(c)}>{primary.label}</Button>
                )}
                {ok && onFixture > 0 && !compact && <Button small kind="primary" icon="team" onClick={() => void moveAgents(c, 'fixture')}>Use for {onFixture} demo agent{onFixture > 1 ? 's' : ''}</Button>}
                {a && a.logins.length > 1 && a.state !== 'not_installed' && (
                  <span className="acct-more">
                    <Button small kind="ghost" onClick={() => setMore(more === c.id ? null : c.id)}>{ok ? 'Switch account ▾' : 'Other ways ▾'}</Button>
                    {more === c.id && (
                      <span className="acct-menu" role="menu">
                        {(ok ? a.logins : a.logins.slice(1)).map((o) => (
                          <button key={o.id} role="menuitem" onClick={() => void signIn(c, o.id)}><strong>{o.label}</strong><em>{o.hint}</em></button>
                        ))}
                      </span>
                    )}
                  </span>
                )}
                {a?.apiKey.supported && a.state !== 'not_installed' && <Button small kind="ghost" icon="key" onClick={() => { setKeyFor(keyFor === c.id ? null : c.id); setKeyText(''); }}>API key</Button>}
                {a?.canSignOut && !compact && <Button small kind="ghost" disabled={busy === c.id} onClick={() => void act(c.id, () => api.signOut(c.id))}>Sign out</Button>}
              </div>

              {keyFor === c.id && a && (
                <form className="acct-key" onSubmit={(e) => { e.preventDefault(); void act(c.id, () => api.saveApiKey(c.id, keyText)).then(() => setKeyFor(null)); }}>
                  <input type="password" autoFocus value={keyText} onChange={(e) => setKeyText(e.target.value)} placeholder={a.apiKey.envVar ? `${a.apiKey.envVar}…` : 'sk-…'} autoComplete="off" spellCheck={false} />
                  <Button small kind="primary" type="submit" disabled={keyText.trim().length < 8 || busy === c.id}>Save</Button>
                  {a.apiKey.saved && <Button small kind="ghost" onClick={() => void act(c.id, () => api.clearApiKey(c.id)).then(() => setKeyFor(null))}>Remove</Button>}
                  <span className="muted small">
                    {c.kind === 'codex' ? 'Handed to "codex login --with-api-key"; Codex stores it.' : 'Encrypted with your OS keychain and passed only to this CLI.'} API usage is billed by the vendor.
                  </span>
                </form>
              )}

              {!compact && (
                <details className="acct-tech">
                  <summary>Details · {a?.agents ?? 0} agent{a?.agents === 1 ? '' : 's'} · <span className={`probe probe-${c.probeState}`}>{PROBE_TEXT[c.probeState] ?? c.probeState}</span></summary>
                  <div className="muted small">Host: {c.host}{c.executable ? ` · ${c.executable}` : ''}</div>
                  <p className="small">{c.probeDetail}</p>
                  <div className="conn-actions">
                    <Button small onClick={() => void api.chooseExecutable(c.id).then(onChange).then(() => scan(false))}>Choose executable…</Button>
                    <Button small disabled={busy === c.id} onClick={() => void probe(c, false)}>{busy === c.id ? 'Checking…' : 'Check install'}</Button>
                    <Button small disabled={busy === c.id} onClick={() => void probe(c, true)}>Verify with live call</Button>
                    {ok && <Button small onClick={() => void moveAgents(c, 'all')}>Use for every agent</Button>}
                    <label className="field inline small">
                      <span>Concurrent runs</span>
                      <input type="number" min={1} max={8} value={c.concurrency} onChange={(e) => void api.saveConnection({ ...c, concurrency: Number(e.target.value) }).then(onChange)} />
                    </label>
                  </div>
                </details>
              )}
            </div>
          );
        })}
      </div>
      {!compact && (
        <p className="muted small acct-foot">
          {onFixture > 0 ? `${onFixture} agent${onFixture > 1 ? 's' : ''} still use the Demo fixture (simulated output, no account needed). ` : ''}
          Signed in elsewhere already? Press <strong>Re-scan this computer</strong> — Specwing reads PATH again and checks the usual install folders.
        </p>
      )}
    </section>
  );
}

/** Several accounts for one vendor (each in its own config folder). The active one is used by every agent on this connection. */
export function ManagedAccounts({ connectionId, onError, onChanged }: { connectionId: string; onError: (m: string) => void; onChanged: () => void }) {
  const [rows, setRows] = useState<ManagedAccount[] | null>(null);
  const [adding, setAdding] = useState<{ accountId: string; session: LoginSession | null; hint: string } | null>(null);
  const timer = useRef<number | null>(null);
  const load = useCallback(async () => {
    const r = await api.listAccounts(connectionId).catch((e) => (onError(cleanError(e)), null));
    if (r) setRows(r);
    return r;
  }, [connectionId, onError]);
  useEffect(() => {
    void load();
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [load]);
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  const done = async (accountId: string) => {
    stop();
    setAdding(null);
    setRows(await api.activateAccount(connectionId, accountId));
    onChanged();
  };

  const add = async () => {
    try {
      const r = await api.addAccount(connectionId);
      if (r.mode === 'terminal' && !r.opened) return onError(`Could not open a terminal. Run: ${r.command}`);
      setAdding({ accountId: r.accountId, session: r.session ?? null, hint: r.hint });
      await load();
      const started = Date.now();
      stop();
      timer.current = window.setInterval(async () => {
        if (r.mode === 'inline') {
          const s = await api.loginSession(connectionId);
          setAdding((a) => (a ? { ...a, session: s } : a));
          if (s?.status === 'done') return void done(r.accountId);
          if (s && s.status !== 'running') {
            stop();
            if (s.status === 'failed') onError(s.error ?? 'Sign-in failed.');
            setAdding(null);
            void load();
          }
        } else {
          const list = await load();
          if (list?.find((x) => x.id === r.accountId && (x.state === 'signed_in' || x.state === 'api_key'))) return void done(r.accountId);
          if (Date.now() - started > 5 * 60_000) {
            stop();
            setAdding(null);
          }
        }
      }, 1500);
    } catch (e) {
      onError(cleanError(e));
    }
  };

  if (!rows) return null;
  return (
    <div className="macct">
      <div className="macct-head"><span className="small muted">Accounts</span><button className="link small" disabled={!!adding} onClick={() => void add()}>+ Add account</button></div>
      {rows.map((r) => (
        <div key={r.id} className={`macct-row ${r.active ? 'on' : ''}`}>
          <input type="radio" name={`acct-${connectionId}`} checked={r.active} onChange={() => void api.activateAccount(connectionId, r.id).then((x) => { setRows(x); onChanged(); })} aria-label={`Use ${r.label}`} />
          <span className="grow">
            <strong>{r.label}</strong>{r.active && <span className="badge">Active</span>}
            <em>{r.account ?? (r.state === 'signed_in' ? r.method ?? 'Signed in' : r.id === 'system' ? 'Your normal login on this computer' : 'Not signed in')}</em>
          </span>
          {r.id !== 'system' && adding?.accountId !== r.id && (
            <button className="icon-btn" title="Remove this account" onClick={() => confirm(`Remove ${r.label}? Its sign-in on this computer is deleted.`) && void api.removeAccount(connectionId, r.id).then((x) => { setRows(x); onChanged(); })}><Icon name="trash" size={13} /></button>
          )}
        </div>
      ))}
      {adding && (
        <div className="acct-live" role="status">
          <div className="acct-live-head"><span className="spin-dot" /> <strong>{adding.session?.code ? 'Enter this code in your browser' : adding.session ? 'Sign in to the new account in your browser' : `Finish in the terminal window. ${adding.hint}`}</strong></div>
          {adding.session?.code && <div className="acct-code" onClick={() => void api.copyText(adding.session!.code!)}>{adding.session.code}</div>}
          <div className="acct-actions">
            {adding.session?.url && <Button small icon="external" onClick={() => void api.openLoginPage(connectionId)}>Open sign-in page</Button>}
            <Button small kind="ghost" onClick={() => { stop(); void api.cancelLogin(connectionId); setAdding(null); void load(); }}>Cancel</Button>
          </div>
          <span className="muted small">Tip: sign in with a different account than the one already active, or use a private browser window.</span>
        </div>
      )}
    </div>
  );
}
