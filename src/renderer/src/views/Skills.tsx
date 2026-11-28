import { useEffect, useState } from 'react';
import type { McpServer, Skill, Snapshot } from '../../../shared/api';
import { MCP_PRESETS, SKILL_CATALOG } from '../../../shared/catalog';
import { api, Button, Chip, Icon, ROLE_COLOR, ROLE_LABEL, WingSpinner, cleanError, initials, skillLabel } from '../ui';

type Tab = 'installed' | 'catalog' | 'mcp' | 'loadouts';

function size(n: number) {
  if (!n) return '';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function SkillsView(props: { snap: Snapshot; onChange: () => Promise<void>; onError: (m: string) => void; tab?: Tab; focusWorker?: string | null }) {
  const [tab, setTab] = useState<Tab>(props.tab ?? 'catalog');
  const [skills, setSkills] = useState<Skill[] | null>(null);
  const [mcp, setMcp] = useState<McpServer[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [sub, setSub] = useState('');
  const [editing, setEditing] = useState<McpServer | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const reload = async () => {
    setSkills(await api.listSkills());
    setMcp(await api.listMcp());
  };
  useEffect(() => {
    void reload();
  }, []);
  useEffect(() => {
    if (props.tab) setTab(props.tab);
  }, [props.tab, props.focusWorker]);

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    try {
      await fn();
      await reload();
      await props.onChange();
    } catch (e) {
      props.onError(cleanError(e));
    } finally {
      setBusy(null);
    }
  };

  const installed = new Set((skills ?? []).map((s) => s.id));
  const enabledMcp = mcp.filter((m) => m.enabled);
  const workers = props.snap.workers.filter((w) => !w.archived);

  return (
    <div className="skills-view">
      <header className="page-head">
        <div>
          <h1>Skills & MCP</h1>
          <p className="muted">Give agents new abilities. Skills are folders of instructions (SKILL.md) the agent reads before it works; MCP servers give it tools such as a real browser.</p>
        </div>
        <Button icon="folder" onClick={() => void api.openSkillsFolder()}>Skills folder</Button>
      </header>
      <div className="tabs flat">
        {([['catalog', 'Catalog', SKILL_CATALOG.length], ['installed', 'Installed', skills?.length ?? 0], ['mcp', 'MCP servers', enabledMcp.length], ['loadouts', 'Agent loadouts', workers.length]] as [Tab, string, number][]).map(([id, l, n]) => (
          <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{l} <span className="count">{n}</span></button>
        ))}
      </div>

      {note && <div className="banner banner-ok" role="status"><Icon name="check" size={14} /> <span>{note}</span><button className="icon-btn" onClick={() => setNote(null)} aria-label="Dismiss"><Icon name="x" size={12} /></button></div>}
      {tab === 'catalog' && (
        <>
          <div className="install-bar">
            <Icon name="link" size={14} />
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/owner/repo  ·  or a …/tree/main/skills/name link" />
            <input className="sub" value={sub} onChange={(e) => setSub(e.target.value)} placeholder="sub-folder (optional)" />
            <Button kind="primary" icon="download" disabled={!url.trim() || busy !== null} onClick={() => void run('git', async () => {
              const r = await api.installSkillGit(url.trim(), sub.trim() || null);
              setUrl('');
              setSub('');
              setNote(`Installed ${r.map((s) => s.name).join(', ')}.`);
            })}>{busy === 'git' ? 'Installing…' : 'Install from Git'}</Button>
            <Button icon="folder" disabled={busy !== null} onClick={() => void run('folder', () => api.installSkillFolder())}>Add folder…</Button>
          </div>
          <div className="catalog">
            {SKILL_CATALOG.map((c) => {
              const have = installed.has(c.id);
              return (
                <div key={c.id} className={`cat-card ${have ? 'have' : ''}`}>
                  <div className="cat-head">
                    <span className="cat-icon"><Icon name={c.tags.includes('video') ? 'film' : c.tags.includes('design') ? 'palette' : c.tags.includes('testing') ? 'flask' : c.tags.includes('mcp') ? 'plug' : c.tags.includes('docs') ? 'book' : 'sparkle'} size={16} /></span>
                    <div className="grow">
                      <strong>{c.name}</strong>
                      <div className="muted small mono">{c.id}</div>
                    </div>
                    {have ? <span className="pill pill-done"><Icon name="check" size={11} /> Installed</span> : null}
                  </div>
                  <p className="small">{c.description}</p>
                  {c.requires && <p className="small warn-text"><Icon name="warn" size={11} /> Needs: {c.requires}</p>}
                  <div className="cat-foot">
                    <span className="muted small">{c.tags.join(' · ')} · {c.license}</span>
                    <Button small kind={have ? 'default' : 'primary'} icon={have ? 'refresh' : 'download'} disabled={busy !== null} onClick={() => void run(c.id, async () => { await api.installSkillGit(c.repo, c.path); setNote(`${have ? 'Updated' : 'Installed'} ${c.name}.`); })}>
                      {busy === c.id ? 'Installing…' : have ? 'Update' : 'Install'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="muted small">Sources: anthropics/skills (Apache-2.0) and mromidev/claude-animated-shorts (MIT). Specwing clones with your own Git; nothing is sent anywhere else.</p>
        </>
      )}

      {tab === 'installed' && (
        skills === null ? <WingSpinner label="Reading skills…" /> : skills.length === 0 ? (
          <div className="empty">No skills yet. Install from the Catalog, paste a Git URL, or add a folder that contains a SKILL.md.</div>
        ) : (
          <table className="grid">
            <thead><tr><th>Skill</th><th>Description</th><th>Source</th><th>Used by</th><th /></tr></thead>
            <tbody>
              {skills.map((s) => {
                const users = workers.filter((w) => props.snap.loadouts[w.id]?.skills.includes(s.id));
                return (
                  <tr key={s.id}>
                    <td><strong>{skillLabel(s)}</strong><div className="muted small mono">{s.id} · {size(s.sizeBytes)}</div></td>
                    <td className="small">{s.description}</td>
                    <td className="small mono ellipsis" style={{ maxWidth: 260 }} title={s.source}>{s.source.replace('https://github.com/', '')}</td>
                    <td className="small">{users.length ? users.map((w) => w.name).join(', ') : <span className="muted">per job only</span>}</td>
                    <td className="row-actions"><button className="link" onClick={() => confirm(`Remove ${s.name}? Agents lose it on their next run.`) && void run(`rm-${s.id}`, () => api.removeSkill(s.id))}>Remove</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )
      )}

      {tab === 'mcp' && (
        <>
          <p className="muted small">Switched-on servers can be given to agents (in their loadout or per job). Specwing writes a per-run config for Claude Code (<span className="mono">--mcp-config</span>) and passes Codex <span className="mono">-c mcp_servers.*</span> overrides. On Windows, npx/uvx are started through <span className="mono">cmd /c</span>.</p>
          <div className="conns">
            {mcp.map((m) => (
              <div key={m.id} className={`conn mcp-card ${m.enabled ? 'on' : ''}`}>
                <div className="conn-head">
                  <strong><Icon name="plug" size={14} /> {m.label}</strong>
                  <label className="switch" title={m.enabled ? 'Switch off' : 'Switch on'}>
                    <input type="checkbox" checked={m.enabled} onChange={(e) => void run(`mcp-${m.id}`, () => api.saveMcp({ ...m, enabled: e.target.checked }))} />
                    <span />
                  </label>
                </div>
                <div className="mono small cmdline">{m.command} {m.args.join(' ')}</div>
                <p className="small">{m.description || <span className="muted">Custom server</span>}</p>
                {m.preset && <p className="muted small">Needs {MCP_PRESETS.find((p) => p.id === m.preset)?.requires ?? 'its runtime'}.</p>}
                <div className="conn-actions">
                  <Button small onClick={() => setEditing(m)}>Edit</Button>
                  {!m.preset && <Button small kind="danger" onClick={() => void run(`rm-${m.id}`, () => api.removeMcp(m.id))}>Remove</Button>}
                  <span className="muted small mono">mcp__{m.id}</span>
                </div>
              </div>
            ))}
            <button className="conn add-card" onClick={() => setEditing({ id: '', label: '', command: 'npx', args: [], env: {}, enabled: true, preset: null, description: '' })}>
              <Icon name="plus" size={18} /> Add custom MCP server
            </button>
          </div>
          {editing && <McpEditor server={editing} onCancel={() => setEditing(null)} onSave={(s) => void run('save-mcp', async () => { await api.saveMcp(s); setEditing(null); })} />}
        </>
      )}

      {tab === 'loadouts' && (
        <>
          <p className="muted small">A loadout is given to the agent on every run: pipeline tasks and direct jobs. Jobs and quick actions can add more for one run.</p>
          <div className="loadouts">
            {workers.map((w) => {
              const lo = props.snap.loadouts[w.id] ?? { skills: [], mcp: [] };
              const save = (next: { skills: string[]; mcp: string[] }) => void run(`lo-${w.id}`, () => api.setLoadout(w.id, next));
              return (
                <div key={w.id} className={`loadout ${props.focusWorker === w.id ? 'focus' : ''}`} style={{ ['--role' as any]: ROLE_COLOR[w.role] }}>
                  <div className="lo-who">
                    <span className="ac-avatar">{initials(w.name)}</span>
                    <div><strong>{w.name}</strong><div className="muted small">{ROLE_LABEL[w.role]}</div></div>
                  </div>
                  <div className="lo-cols">
                    <div className="chips">
                      {(skills ?? []).map((s) => (
                        <Chip key={s.id} icon="sparkle" on={lo.skills.includes(s.id)} onClick={() => save({ ...lo, skills: lo.skills.includes(s.id) ? lo.skills.filter((x) => x !== s.id) : [...lo.skills, s.id] })}>{skillLabel(s)}</Chip>
                      ))}
                      {!(skills ?? []).length && <span className="muted small">Install skills first.</span>}
                    </div>
                    <div className="chips">
                      {enabledMcp.map((m) => (
                        <Chip key={m.id} icon="plug" on={lo.mcp.includes(m.id)} onClick={() => save({ ...lo, mcp: lo.mcp.includes(m.id) ? lo.mcp.filter((x) => x !== m.id) : [...lo.mcp, m.id] })}>{m.label}</Chip>
                      ))}
                      {!enabledMcp.length && <span className="muted small">Switch on an MCP server first.</span>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function McpEditor({ server, onCancel, onSave }: { server: McpServer; onCancel: () => void; onSave: (s: McpServer) => void }) {
  const [s, setS] = useState(server);
  const [args, setArgs] = useState(server.args.join('\n'));
  const [env, setEnv] = useState(Object.entries(server.env).map(([k, v]) => `${k}=${v}`).join('\n'));
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="modal">
        <header><h2>{server.id ? `Edit ${server.label}` : 'Add MCP server'}</h2><button className="icon-btn" onClick={onCancel}><Icon name="x" /></button></header>
        <div className="row2">
          <label className="field"><span>Name</span><input value={s.label} onChange={(e) => setS({ ...s, label: e.target.value, id: server.id || e.target.value })} placeholder="GitHub" /></label>
          <label className="field"><span>Tool prefix</span><input value={s.id} disabled={!!server.id} onChange={(e) => setS({ ...s, id: e.target.value })} placeholder="github" /></label>
        </div>
        <label className="field"><span>Command</span><input className="mono" value={s.command} onChange={(e) => setS({ ...s, command: e.target.value })} placeholder="npx" /></label>
        <label className="field"><span>Arguments <em>one per line</em></span><textarea className="mono" rows={3} value={args} onChange={(e) => setArgs(e.target.value)} placeholder="-y&#10;@modelcontextprotocol/server-github" /></label>
        <label className="field"><span>Environment <em>KEY=value per line · stored on this computer</em></span><textarea className="mono" rows={3} value={env} onChange={(e) => setEnv(e.target.value)} placeholder="GITHUB_PERSONAL_ACCESS_TOKEN=…" /></label>
        <label className="field"><span>Description</span><input value={s.description} onChange={(e) => setS({ ...s, description: e.target.value })} /></label>
        <footer>
          <span className="muted small">Agents start this command themselves when they run.</span>
          <Button onClick={onCancel}>Cancel</Button>
          <Button kind="primary" disabled={!s.label.trim() || !s.command.trim()} onClick={() => onSave({
            ...s, args: args.split('\n').map((x) => x.trim()).filter(Boolean),
            env: Object.fromEntries(env.split('\n').map((l) => l.trim()).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()])),
          })}>Save</Button>
        </footer>
      </div>
    </div>
  );
}
