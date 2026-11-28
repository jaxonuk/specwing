import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui';

export interface PaletteItem {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

export function Palette({ items, onClose }: { items: PaletteItem[]; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const list = useMemo(() => {
    const s = q.toLowerCase().trim();
    return s ? items.filter((x) => x.label.toLowerCase().includes(s)) : items;
  }, [q, items]);
  const choose = (x: PaletteItem | undefined) => {
    if (!x) return;
    onClose();
    x.run();
  };
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-label="Command palette">
        <div className="palette-input">
          <Icon name="search" />
          <input
            ref={input}
            value={q}
            placeholder="Type a command or task…"
            onChange={(e) => { setQ(e.target.value); setI(0); }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'ArrowDown') { e.preventDefault(); setI((n) => Math.min(n + 1, list.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setI((n) => Math.max(n - 1, 0)); }
              if (e.key === 'Enter') choose(list[i]);
            }}
          />
        </div>
        <ul role="listbox">
          {list.slice(0, 14).map((x, n) => (
            <li key={x.id} role="option" aria-selected={n === i} className={n === i ? 'active' : ''} onMouseEnter={() => setI(n)} onMouseDown={() => choose(x)}>
              <span className="ellipsis">{x.label}</span>
              {x.hint && <kbd>{x.hint}</kbd>}
            </li>
          ))}
          {!list.length && <li className="muted">No matches</li>}
        </ul>
      </div>
    </div>
  );
}
