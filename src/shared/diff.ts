// Minimal unified-diff parser for the diff inspector (unified and split views).

export interface DiffLine {
  kind: 'context' | 'add' | 'del';
  text: string;
  oldNo: number | null;
  newNo: number | null;
}

export interface DiffHunk {
  header: string;
  lines: DiffLine[];
}

export interface DiffFileView {
  path: string;
  oldPath: string;
  isNew: boolean;
  isDeleted: boolean;
  binary: boolean;
  hunks: DiffHunk[];
}

export function parseUnifiedDiff(diff: string): DiffFileView[] {
  const files: DiffFileView[] = [];
  let file: DiffFileView | null = null;
  let hunk: DiffHunk | null = null;
  let oldNo = 0;
  let newNo = 0;
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('diff --git ')) {
      const m = raw.match(/^diff --git a\/(.+) b\/(.+)$/);
      file = { path: m?.[2] ?? raw.slice(11), oldPath: m?.[1] ?? '', isNew: false, isDeleted: false, binary: false, hunks: [] };
      files.push(file);
      hunk = null;
      continue;
    }
    if (!file) continue;
    if (raw.startsWith('new file mode')) file.isNew = true;
    else if (raw.startsWith('deleted file mode')) file.isDeleted = true;
    else if (raw.startsWith('Binary files')) file.binary = true;
    else if (raw.startsWith('@@')) {
      const m = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      oldNo = Number(m?.[1] ?? 0);
      newNo = Number(m?.[2] ?? 0);
      hunk = { header: raw, lines: [] };
      file.hunks.push(hunk);
    } else if (hunk) {
      if (raw.startsWith('+') && !raw.startsWith('+++')) hunk.lines.push({ kind: 'add', text: raw.slice(1), oldNo: null, newNo: newNo++ });
      else if (raw.startsWith('-') && !raw.startsWith('---')) hunk.lines.push({ kind: 'del', text: raw.slice(1), oldNo: oldNo++, newNo: null });
      else if (raw.startsWith(' ')) hunk.lines.push({ kind: 'context', text: raw.slice(1), oldNo: oldNo++, newNo: newNo++ });
    }
  }
  return files;
}

/** Pair deletions and additions side by side for the split view. */
export function splitRows(h: DiffHunk): { left: DiffLine | null; right: DiffLine | null }[] {
  const rows: { left: DiffLine | null; right: DiffLine | null }[] = [];
  let dels: DiffLine[] = [];
  let adds: DiffLine[] = [];
  const flush = () => {
    const n = Math.max(dels.length, adds.length);
    for (let i = 0; i < n; i++) rows.push({ left: dels[i] ?? null, right: adds[i] ?? null });
    dels = [];
    adds = [];
  };
  for (const l of h.lines) {
    if (l.kind === 'del') dels.push(l);
    else if (l.kind === 'add') adds.push(l);
    else {
      flush();
      rows.push({ left: l, right: l });
    }
  }
  flush();
  return rows;
}
