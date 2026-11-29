import { useState } from 'react';
import type { Snapshot } from '../../../shared/api';
import { Button, Icon, Wing } from '../ui';
import { AccountsPanel } from './Accounts';
import { TeamBuilder } from './TeamBuilder';

const STEPS = ['Welcome', 'Connect AI', 'Your team', 'Repository', 'Tour'] as const;

const TOUR: { icon: string; title: string; body: string; key?: string }[] = [
  { icon: 'studio', title: 'Studio', body: 'Your office. See who is working on what; click agents to select them, then Assign job.', key: 'Ctrl+2' },
  { icon: 'plus', title: 'Assign task', body: 'A ticket goes through the pipeline: acceptance criteria → build → tests → review → patch or pull request.', key: 'Ctrl+N' },
  { icon: 'bolt', title: 'Quick actions', body: 'One-click jobs: fix a bug, design a screen, brand kit, product video, landing copy, data report…', key: 'Ctrl+Shift+A' },
  { icon: 'team', title: 'Agents', body: 'AI accounts, your team, permissions and each agent’s skills. Build or grow the team any time.' },
  { icon: 'sparkle', title: 'Skills & MCP', body: 'Install skills (Remotion, Playwright, design…) and tools, then give them to agents.', key: 'Ctrl+3' },
  { icon: 'terminal', title: 'Terminal', body: 'Every agent and repository has a live terminal. Watch the work or run your own commands.', key: 'Ctrl+`' },
];

/** First-run guide: connect an AI account, build a team, add a repository, then a short tour. Re-open it from the palette or Settings. */
export function Onboarding(props: {
  snap: Snapshot;
  onChange: () => Promise<void>;
  onError: (m: string) => void;
  onOpenRepository: () => Promise<void>;
  onSample: () => Promise<void>;
  onFinish: (goTo?: 'studio' | 'team') => void;
}) {
  const { snap } = props;
  const [step, setStep] = useState(0);
  const [hired, setHired] = useState(0);
  const team = snap.workers.filter((w) => !w.archived);
  const realConn = snap.connections.some((c) => c.kind !== 'fixture' && (c.probeState === 'verified_live' || c.probeState === 'installed')) ;
  const realAgents = team.filter((w) => w.connectionId !== 'conn_fixture').length;
  const next = () => setStep((s) => Math.min(STEPS.length - 1, s + 1));

  return (
    <div className="modal-backdrop onb-backdrop">
      <div className="modal onb" role="dialog" aria-label="Getting started">
        <header className="onb-head">
          <ol className="onb-steps">
            {STEPS.map((s, i) => (
              <li key={s} className={i === step ? 'now' : i < step ? 'done' : ''}>
                <button onClick={() => setStep(i)}><span>{i < step ? '✓' : i + 1}</span> {s}</button>
              </li>
            ))}
          </ol>
          <button className="link small" onClick={() => props.onFinish()}>Skip tour</button>
        </header>

        <div className="onb-body">
          {step === 0 && (
            <div className="onb-welcome">
              <Wing size={56} />
              <h1>Welcome to Specwing</h1>
              <p className="lead">Your AI workspace: a team of agents — developers, QA, designers, motion & video, writers, data and DevOps — working in your repositories, each in its own branch.</p>
              <div className="onb-points">
                <div><Icon name="login" /> <strong>Bring your AI plan</strong><span>Claude, ChatGPT (Codex) or Google (Gemini). Sign in with the vendor’s own login.</span></div>
                <div><Icon name="team" /> <strong>Build your team</strong><span>Pick roles or a template. Every agent has its own permissions and skills.</span></div>
                <div><Icon name="check" /> <strong>Get proof, not promises</strong><span>Tickets come back with tests, screenshots and an acceptance record.</span></div>
              </div>
              <p className="muted small">About 3 minutes. You can change everything later.</p>
            </div>
          )}

          {step === 1 && (
            <div>
              <h2>Connect an AI account</h2>
              <p className="muted">Pick the plan you already pay for. Specwing installs or finds the vendor’s app on this computer and opens its sign-in. One account is enough — every agent can use it.</p>
              <AccountsPanel snap={snap} onChange={props.onChange} onError={props.onError} compact />
              <p className="muted small onb-note"><Icon name="warn" size={12} /> No account yet? Skip this step: agents run on the built-in demo, which simulates their work so you can look around.</p>
            </div>
          )}

          {step === 2 && (
            <div>
              <h2>Build your team</h2>
              <p className="muted">{team.length ? `You have ${team.length} agent${team.length > 1 ? 's' : ''}. Add more, or continue.` : 'Start with a template — the Product squad runs the full ticket-to-PR pipeline — or pick roles one by one.'}</p>
              {hired > 0 && <div className="banner banner-ok small"><Icon name="check" size={13} /> Hired {hired} agent{hired > 1 ? 's' : ''}. They’re at their desks in the Studio.</div>}
              <TeamBuilder snap={snap} hideHeader initialSquad={team.length ? null : 'product'} onError={props.onError}
                onHired={(n) => { setHired((h) => h + n); void props.onChange(); }} />
            </div>
          )}

          {step === 3 && (
            <div>
              <h2>Add a repository</h2>
              <p className="muted">Agents work in Git worktrees next to your repository and never touch your uncommitted changes.</p>
              <div className="onb-choices">
                <button className="onb-choice" onClick={() => void props.onOpenRepository().then(next)}>
                  <Icon name="folder" size={22} /><strong>Open a repository</strong><span>Any folder with a Git repository.</span>
                </button>
                <button className="onb-choice" onClick={() => void props.onSample().then(() => props.onFinish())}>
                  <Icon name="play" size={22} /><strong>Try the sample ticket</strong><span>A small storefront with a real bug. Watch the pipeline fix and verify it.</span>
                </button>
              </div>
              {snap.projects.length > 0 && <p className="muted small">Already added: {snap.projects.map((p) => p.name).join(', ')}.</p>}
            </div>
          )}

          {step === 4 && (
            <div>
              <h2>Where things are</h2>
              <div className="onb-tour">
                {TOUR.map((t) => (
                  <div key={t.title} className="onb-card">
                    <Icon name={t.icon} size={18} />
                    <strong>{t.title}{t.key && <kbd>{t.key}</kbd>}</strong>
                    <span>{t.body}</span>
                  </div>
                ))}
              </div>
              <div className="onb-summary">
                <span className={realConn ? 'ok' : ''}><Icon name={realConn ? 'check' : 'dot'} size={13} /> AI account {realConn ? 'connected' : 'not connected — demo mode'}</span>
                <span className={team.length ? 'ok' : ''}><Icon name={team.length ? 'check' : 'dot'} size={13} /> {team.length} agent{team.length === 1 ? '' : 's'}{realAgents ? ` (${realAgents} real)` : ''}</span>
                <span className={snap.projects.length ? 'ok' : ''}><Icon name={snap.projects.length ? 'check' : 'dot'} size={13} /> {snap.projects.length} repositor{snap.projects.length === 1 ? 'y' : 'ies'}</span>
              </div>
            </div>
          )}
        </div>

        <footer className="onb-foot">
          {step > 0 && <Button kind="ghost" onClick={() => setStep(step - 1)}>Back</Button>}
          <span className="grow" />
          {step === 0 && <Button kind="primary" icon="chevron" onClick={next}>Get started</Button>}
          {step === 1 && <Button kind="primary" onClick={next}>{realConn ? 'Next' : 'Skip — use the demo'}</Button>}
          {step === 2 && <Button kind="primary" onClick={next}>{team.length ? 'Next' : 'Skip for now'}</Button>}
          {step === 3 && <Button kind="primary" onClick={next}>{snap.projects.length ? 'Next' : 'Later'}</Button>}
          {step === 4 && <Button kind="primary" icon="studio" onClick={() => props.onFinish(team.length ? 'studio' : 'team')}>{team.length ? 'Open the Studio' : 'Go to Agents'}</Button>}
        </footer>
      </div>
    </div>
  );
}
