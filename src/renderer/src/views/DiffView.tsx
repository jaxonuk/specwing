import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { parseUnifiedDiff, splitRows, type DiffFileView, type DiffHunk, type DiffLine } from '../../../shared/diff';
import { api, Button, Icon, short } from '../ui';

interface Anchor {
  file: string;
  hunkHeader: string;
  lineText: string;
}

export function DiffView({ d, onError, reload, focusRequest }: { d: any; onError: (m: string) => void; reload: () => Promise<void>; focusRequest: { kind: string; n: number } | null }) {
  const revisions: { revision: string; label: string }[] = d.artifacts.filter((a: any) => a.kind === 'revision').map((a: any) => ({ revision: a.revision, label: a.label }));
  const [rev, setRev] = useState<string | null>(null);
  const current = rev ?? d.task.candidateSha;
  const [mode, setMode] = useState<'unified' | 'split'>('unified');
  const [files, setFiles] = useState<DiffFileView[]>([]);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [note, setNote] = useState('');
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!current) return;
    void api.taskDiff(d.task.id, current).then((r) => setFiles(parseUnifiedDiff(r.diff))).catch((e) => onError(e.message));
  }, [d.task.id, current, onError]);

  useEffect(() => {
    if (focusRequest?.kind === 'diff') top.current?.scrollIntoView();
  }, [focusRequest]);

  const notes: any[] = d.notes;
  const openNotes = notes.filter((n) => n.status === 'open' || n.status === 'unanchored');
  const unanchored = notes.filter((n) => n.status === 'unanchored');

  const save = async () => {
    if (!anchor || !note.trim()) return;
    try {
      await api.reviewHunk({ taskId: d.task.id, ...anchor, body: note });
      setNote('');
      setAnchor(null);
      await reload();
    } catch (e) {
      onError((e as Error).message);
    }
  };

  if (!d.task.candidateSha) return <div className="empty">The diff appears after the first candidate revision is committed in the task worktree.</div>;

  return (
    <div className="diff" ref={top}>
      <div className="diff-tools">
        <select value={current} onChange={(e) => setRev(e.target.value)} aria-label="Revision">
          {revisions.map((r) => <option key={r.revision} value={r.revision}>{r.label}{r.revision === d.task.candidateSha ? ' (current)' : ''}</option>)}
        </select>
        <div className="seg">
          <button className={mode === 'unified' ? 'active' : ''} onClick={() => setMode('unified')}>Unified</button>
          <button className={mode === 'split' ? 'active' : ''} onClick={() => setMode('split')}>Split</button>
        </div>
        <span className="grow" />
        {openNotes.length > 0 && d.task.status !== 'implementing' && d.task.status !== 'repairing' && (
          <Button small kind="primary" icon="comment" onClick={async () => { try { await api.sendReviewNotes(d.task.id); await reload(); } catch (e) { onError((e as Error).message); } }}>
            Send {openNotes.length} note{openNotes.length === 1 ? '' : 's'} to developer
          </Button>
        )}
      </div>
      <p className="muted small">Base <span className="mono">{short(d.task.baseSha)}</span> → <span className="mono">{short(current)}</span>. Click a line to leave a note for the assigned developer.</p>
      {unanchored.length > 0 && <EarlierNotes taskId={d.task.id} notes={unanchored} />}
      {files.map((f) => (
        <div key={f.path} className="diff-file">
          <div className="diff-file-head">
            <span className="mono ellipsis">{f.path}</span>
            {f.isNew && <span className="tag">new</span>}
            {f.isDeleted && <span className="tag">deleted</span>}
            <button className="icon-btn" title="Copy path" onClick={() => void api.copyText(f.path)}><Icon name="copy" size={12} /></button>
          </div>
          {f.binary && <div className="muted small pad">Binary file</div>}
          {f.hunks.map((h) => (
            <HunkView key={h.header} file={f.path} hunk={h} mode={mode} notes={notes.filter((n) => n.file === f.path && n.status !== 'unanchored')}
              anchor={anchor} onPick={(lineText) => setAnchor({ file: f.path, hunkHeader: h.header, lineText })}
              composer={anchor && anchor.file === f.path && anchor.hunkHeader === h.header ? (
                <div className="composer">
                  <textarea autoFocus rows={2} placeholder="e.g. Changing colors should restore the selected size" value={note} onChange={(e) => setNote(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void save(); if (e.key === 'Escape') setAnchor(null); }} />
                  <div className="composer-actions">
                    <span className="muted small">Attached to <span className="mono">{short(current)}</span> · {f.path}</span>
                    <Button small onClick={() => setAnchor(null)}>Cancel</Button>
                    <Button small kind="primary" disabled={!note.trim()} onClick={() => void save()}>Add note</Button>
                  </div>
                </div>
              ) : null} />
          ))}
        </div>
      ))}
    </div>
  );
}

function HunkView(props: { file: string; hunk: DiffHunk; mode: 'unified' | 'split'; notes: any[]; anchor: Anchor | null; onPick: (lineText: string) => void; composer: ReactNode }) {
  const { hunk } = props;
  const noteFor = (l: DiffLine | null) => (l ? props.notes.filter((n) => n.lineText === l.text && n.hunkHeader === hunk.header) : []);
  const isPicked = (l: DiffLine | null) => !!l && props.anchor?.lineText === l.text && props.anchor.hunkHeader === hunk.header;
  return (
    <div className="hunk">
      <div className="hunk-head mono">{hunk.header}</div>
      {props.mode === 'unified' ? (
        <table className="code">
          <tbody>
            {hunk.lines.map((l, i) => (
              <LineRows key={i} notes={noteFor(l)} picked={isPicked(l)}>
                <tr className={`ln ln-${l.kind}`} onClick={() => props.onPick(l.text)}>
                  <td className="no">{l.oldNo ?? ''}</td>
                  <td className="no">{l.newNo ?? ''}</td>
                  <td className="sign">{l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : ' '}</td>
                  <td className="txt">{l.text}</td>
                </tr>
              </LineRows>
            ))}
          </tbody>
        </table>
      ) : (
        <table className="code split">
          <tbody>
            {splitRows(hunk).map((r, i) => (
              <LineRows key={i} notes={[...noteFor(r.left), ...(r.right !== r.left ? noteFor(r.right) : [])]} picked={isPicked(r.right) || isPicked(r.left)} cols={4}>
                <tr className="ln">
                  <td className="no">{r.left?.oldNo ?? ''}</td>
                  <td className={`txt ${r.left?.kind === 'del' ? 'ln-del' : ''}`} onClick={() => r.left && props.onPick(r.left.text)}>{r.left?.text ?? ''}</td>
                  <td className="no">{r.right?.newNo ?? ''}</td>
                  <td className={`txt ${r.right?.kind === 'add' ? 'ln-add' : ''}`} onClick={() => r.right && props.onPick(r.right.text)}>{r.right?.text ?? ''}</td>
                </tr>
              </LineRows>
            ))}
          </tbody>
        </table>
      )}
      {props.composer}
    </div>
  );
}

function LineRows({ children, notes, picked, cols = 4 }: { children: ReactNode; notes: any[]; picked: boolean; cols?: number }) {
  return (
    <>
      {children}
      {notes.map((n) => (
        <tr key={n.id} className="note-row">
          <td colSpan={cols}>
            <div className={`note note-${n.status}`}><Icon name="comment" size={12} /> {n.body} <span className="muted small">· {n.status} · {short(n.revision)}</span></div>
          </td>
        </tr>
      ))}
      {picked && (
        <tr className="picked-row"><td colSpan={cols} /></tr>
      )}
    </>
  );
}

function EarlierNotes({ taskId, notes }: { taskId: string; notes: any[] }) {
  const [snips, setSnips] = useState<Record<string, DiffHunk | null>>({});
  const key = useMemo(() => notes.map((n) => n.id).join(','), [notes]);
  useEffect(() => {
    void (async () => {
      const out: Record<string, DiffHunk | null> = {};
      for (const n of notes) {
        const r = await api.taskDiff(taskId, n.revision);
        const f = parseUnifiedDiff(r.diff).find((x) => x.path === n.file);
        out[n.id] = f?.hunks.find((h) => h.header === n.hunkHeader) ?? null;
      }
      setSnips(out);
    })();
  }, [taskId, key]);
  return (
    <div className="earlier">
      <div className="warn-text small"><Icon name="warn" size={12} /> {notes.length} note{notes.length === 1 ? '' : 's'} could not be matched to the new revision. Showing the earlier diff:</div>
      {notes.map((n) => (
        <div key={n.id} className="earlier-note">
          <div className="note note-unanchored"><Icon name="comment" size={12} /> {n.body} <span className="muted small">· {n.file} @ {short(n.revision)}</span></div>
          {snips[n.id] && (
            <table className="code"><tbody>
              {snips[n.id]!.lines.map((l, i) => (
                <tr key={i} className={`ln ln-${l.kind} ${l.text === n.lineText ? 'hl' : ''}`}><td className="sign">{l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : ' '}</td><td className="txt">{l.text}</td></tr>
              ))}
            </tbody></table>
          )}
        </div>
      ))}
    </div>
  );
}
