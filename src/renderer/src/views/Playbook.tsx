import { useCallback, useEffect, useState } from 'react';
import type { Project } from '../../../shared/api';
import { api, Button } from '../ui';

const SUGGESTED = ['Unavailable inventory', 'Which tests count', 'Allowed environments', 'Changes that require human review'];

export function PlaybookView({ projects, projectId, onError }: { projects: Project[]; projectId: string; onError: (m: string) => void }) {
  const [pid, setPid] = useState(projectId);
  const [rules, setRules] = useState<{ id: string; version: number; topic: string; rule: string; author: string; savedAt: string }[]>([]);
  const [history, setHistory] = useState<{ id: string; rows: any[] } | null>(null);
  const [draft, setDraft] = useState<{ id?: string; topic: string; rule: string } | null>(null);
  const load = useCallback(async () => setRules(await api.activeRules(pid)), [pid]);
  useEffect(() => {
    void load();
  }, [load]);
  const save = async () => {
    if (!draft) return;
    try {
      await api.saveRule({ projectId: pid, topic: draft.topic, rule: draft.rule, id: draft.id });
      setDraft(null);
      await load();
    } catch (e) {
      onError((e as Error).message);
    }
  };
  return (
    <div className="playbook">
      <header className="page-head">
        <div>
          <h1>Repository playbook</h1>
          <p className="muted">The few recurring decisions that change output. Rules are only saved when an owner saves them, and every version is kept so a run can say which rule it followed.</p>
        </div>
        <select value={pid} onChange={(e) => setPid(e.target.value)}>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </header>
      {rules.length === 0 && <div className="empty">No rules yet. Answer a decision with "Save as a repository rule", or add one here.</div>}
      <ul className="rules">
        {rules.map((r) => (
          <li key={r.id} className="rule">
            <div><strong>{r.topic}</strong> <span className="muted small">v{r.version} · {r.author} · {new Date(r.savedAt).toLocaleString()}</span></div>
            <p>{r.rule}</p>
            <div className="row-actions">
              <button className="link" onClick={() => setDraft({ id: r.id, topic: r.topic, rule: r.rule })}>Edit</button>
              <button className="link" onClick={async () => setHistory({ id: r.id, rows: await api.ruleHistory(r.id) })}>History</button>
              <button className="link" onClick={async () => { await api.retireRule(r.id); await load(); }}>Retire</button>
            </div>
            {history?.id === r.id && (
              <ol className="rule-history">{history.rows.map((h) => <li key={h.version}><span className="mono">v{h.version}</span> {h.rule} <span className="muted small">· {h.author} · {new Date(h.saved_at).toLocaleString()}</span></li>)}</ol>
            )}
          </li>
        ))}
      </ul>
      {draft ? (
        <div className="rule-editor">
          <label className="field"><span>Topic</span><input list="rule-topics" value={draft.topic} onChange={(e) => setDraft({ ...draft, topic: e.target.value })} /></label>
          <datalist id="rule-topics">{SUGGESTED.map((s) => <option key={s} value={s} />)}</datalist>
          <label className="field"><span>Rule</span><textarea rows={3} value={draft.rule} onChange={(e) => setDraft({ ...draft, rule: e.target.value })} /></label>
          <div className="row-actions"><Button onClick={() => setDraft(null)}>Cancel</Button><Button kind="primary" disabled={!draft.topic.trim() || !draft.rule.trim()} onClick={() => void save()}>Save rule</Button></div>
        </div>
      ) : (
        <Button icon="plus" onClick={() => setDraft({ topic: SUGGESTED[0]!, rule: '' })}>Add rule</Button>
      )}
    </div>
  );
}
