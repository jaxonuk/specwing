import { useEffect, useState } from 'react';
import { QUICK_ACTIONS, type QuickAction } from '../../../shared/catalog';
import { Icon } from '../ui';

export function QuickActionGrid({ onPick, installed, limit }: { onPick: (a: QuickAction) => void; installed: Set<string>; limit?: number }) {
  const list = limit ? QUICK_ACTIONS.slice(0, limit) : QUICK_ACTIONS;
  return (
    <div className="qa-grid">
      {list.map((a) => {
        const missing = a.skills.filter((s) => !installed.has(s));
        return (
          <button key={a.id} className="qa-card" onClick={() => onPick(a)}>
            <span className={`qa-icon qa-${a.id}`}><Icon name={a.icon} size={18} /></span>
            <span className="qa-text">
              <strong>{a.title}</strong>
              <span className="muted small">{a.subtitle}</span>
              <span className="qa-meta">
                <span className={`mode-tag mode-${a.mode}`}>{a.mode === 'task' ? 'Task' : a.readonly ? 'Job · read-only' : 'Job'}</span>
                {a.skills.length > 0 && <span className={`small ${missing.length ? 'warn-text' : 'muted'}`}><Icon name="sparkle" size={10} /> {a.skills.length - missing.length}/{a.skills.length}</span>}
                {a.mcp.length > 0 && <span className="small muted"><Icon name="plug" size={10} /> {a.mcp.join(', ')}</span>}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function QuickActionsModal({ onPick, onClose, installed }: { onPick: (a: QuickAction) => void; onClose: () => void; installed: Set<string> }) {
  const [q, setQ] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const filtered = QUICK_ACTIONS.filter((a) => `${a.title} ${a.subtitle} ${a.skills.join(' ')}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal qa-modal">
        <header>
          <h2><Icon name="bolt" size={16} /> Quick actions</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </header>
        <div className="palette-input boxed">
          <Icon name="search" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an action: bug, design, video, tests…" />
        </div>
        <div className="qa-grid">
          {filtered.map((a) => (
            <button key={a.id} className="qa-card" onClick={() => onPick(a)}>
              <span className={`qa-icon qa-${a.id}`}><Icon name={a.icon} size={18} /></span>
              <span className="qa-text">
                <strong>{a.title}</strong>
                <span className="muted small">{a.subtitle}</span>
                <span className="qa-meta">
                  <span className={`mode-tag mode-${a.mode}`}>{a.mode === 'task' ? 'Task' : a.readonly ? 'Job · read-only' : 'Job'}</span>
                  {a.skills.map((s) => <span key={s} className={`mini-chip ${installed.has(s) ? '' : 'missing'}`}>{s}</span>)}
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
