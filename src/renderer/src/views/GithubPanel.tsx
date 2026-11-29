import { useCallback, useEffect, useRef, useState } from 'react';
import type { GithubStatus, LoginSession } from '../../../shared/api';
import { api, Button, Icon, cleanError } from '../ui';

/** GitHub through the GitHub CLI: in-app device sign-in, status and sign-out. */
export function GithubPanel({ onError, compact, onStatus }: { onError: (m: string) => void; compact?: boolean; onStatus?: (s: GithubStatus) => void }) {
  const [st, setSt] = useState<GithubStatus | null>(null);
  const [sess, setSess] = useState<LoginSession | null>(null);
  const [installing, setInstalling] = useState(false);
  const timer = useRef<number | null>(null);
  const refresh = useCallback(async () => {
    const s = await api.githubStatus().catch(() => null);
    if (s) {
      setSt(s);
      onStatus?.(s);
    }
    return s;
  }, [onStatus]);
  useEffect(() => {
    void refresh();
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [refresh]);
  const poll = (fn: () => Promise<boolean>, ms: number) => {
    if (timer.current) clearInterval(timer.current);
    timer.current = window.setInterval(async () => {
      if (await fn().catch(() => true)) {
        if (timer.current) clearInterval(timer.current);
        timer.current = null;
      }
    }, ms);
  };

  const signIn = async () => {
    try {
      setSess(await api.githubLogin());
      poll(async () => {
        const s = await api.githubSession();
        setSess(s);
        if (s?.status === 'running') return false;
        await refresh();
        return true;
      }, 1500);
    } catch (e) {
      onError(cleanError(e));
    }
  };
  const install = async () => {
    const r = await api.githubInstall();
    if (!r.opened) return onError(`Run this in a terminal: ${r.command}`);
    setInstalling(true);
    const started = Date.now();
    poll(async () => {
      const s = await refresh();
      if (s?.installed || Date.now() - started > 10 * 60_000) {
        setInstalling(false);
        return true;
      }
      return false;
    }, 4000);
  };

  if (!st) return <div className="muted small">Checking GitHub…</div>;
  return (
    <div className={`acct gh ${st.signedIn ? 'ok' : ''}`} style={{ ['--tint' as any]: '#8b949e' }}>
      <div className="acct-head">
        <span className="acct-mark"><Icon name="branch" size={15} /></span>
        <div className="grow"><strong>GitHub</strong><div className="muted small">Issues → tasks, pull requests</div></div>
        <span className={`acct-state st-${st.signedIn ? 'signed_in' : st.installed ? 'signed_out' : 'not_installed'}`}>{st.signedIn ? 'Connected' : st.installed ? 'Not signed in' : 'Not installed'}</span>
      </div>
      {st.signedIn ? <div className="acct-who"><Icon name="agent" size={13} /> {st.account ?? 'Signed in'}</div> : <p className="small muted">{st.detail}</p>}
      {sess?.status === 'running' && (
        <div className="acct-live" role="status">
          <div className="acct-live-head"><span className="spin-dot" /> <strong>{sess.code ? 'Enter this code on github.com' : 'Waiting for GitHub…'}</strong></div>
          {sess.code && <div className="acct-code" onClick={() => void api.copyText(sess.code!)} title="Click to copy">{sess.code}</div>}
          <div className="acct-actions">
            {sess.url && <Button small icon="external" onClick={() => void api.githubOpenPage()}>Open github.com/login/device</Button>}
            <Button small kind="ghost" onClick={() => void api.githubCancel().then(() => setSess(null))}>Cancel</Button>
          </div>
        </div>
      )}
      {sess?.status === 'failed' && <div className="banner banner-warn small"><Icon name="warn" size={13} /> <span>{sess.error}</span></div>}
      <div className="acct-actions">
        {!st.installed && <Button small kind="primary" icon="download" disabled={installing} onClick={() => void install()}>{installing ? 'Installing…' : 'Install GitHub CLI'}</Button>}
        {st.installed && !st.signedIn && sess?.status !== 'running' && <Button small kind="primary" icon="login" onClick={() => void signIn()}>Sign in with GitHub</Button>}
        {st.signedIn && !compact && <Button small kind="ghost" onClick={() => void api.githubLogout().then(setSt)}>Sign out</Button>}
        <Button small kind="ghost" icon="refresh" onClick={() => void refresh()}>Re-check</Button>
      </div>
    </div>
  );
}
