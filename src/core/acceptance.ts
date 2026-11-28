import type { Criterion } from './types.ts';

export const RESULT_LABEL: Record<Criterion['result'], string> = {
  passed: 'Passed',
  failed: 'Failed',
  unverified: 'Unverified',
  accepted_manually: 'Accepted manually',
};

const ICON: Record<Criterion['result'], string> = {
  passed: '✅',
  failed: '❌',
  unverified: '⚠️',
  accepted_manually: '🟦',
};

export interface EvidenceRef {
  label: string;
  url?: string | null;
}

function cell(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function summarizeRecord(criteria: Criterion[]) {
  const n = criteria.length;
  const passed = criteria.filter((c) => c.result === 'passed').length;
  const manual = criteria.filter((c) => c.result === 'accepted_manually').length;
  const failed = criteria.filter((c) => c.result === 'failed').length;
  const unverified = criteria.filter((c) => c.result === 'unverified').length;
  return { n, passed, manual, failed, unverified, checked: passed + manual + failed, complete: n > 0 && passed + manual === n };
}

/**
 * The acceptance record as GitHub-flavored Markdown. Rows that need a human
 * (failed, unverified, stale, visual without screenshot) come first so a reviewer
 * can see what needs attention in seconds.
 */
export function acceptanceMarkdown(
  criteria: Criterion[],
  evidence: (c: Criterion) => EvidenceRef[],
  opts: { candidate: string | null; hasScreenshot: (c: Criterion) => boolean },
): string {
  const s = summarizeRecord(criteria);
  const attention = (c: Criterion) =>
    c.result === 'failed' || c.result === 'unverified' || !!c.staleReason || (c.visual && c.result === 'passed' && !opts.hasScreenshot(c));
  const rows = [...criteria].sort((a, b) => Number(attention(b)) - Number(attention(a)));
  const lines: string[] = [];
  lines.push(`**${s.passed + s.manual} of ${s.n} criteria verified** at \`${opts.candidate?.slice(0, 10) ?? 'no revision'}\`` +
    (s.failed ? ` · ${s.failed} failed` : '') + (s.unverified ? ` · ${s.unverified} unverified` : '') + (s.manual ? ` · ${s.manual} accepted manually` : ''));
  lines.push('');
  lines.push('| ID | Requirement | Result | Evidence | Checked revision |');
  lines.push('|---|---|---|---|---|');
  for (const c of rows) {
    const ev = evidence(c).map((e) => (e.url ? `[${cell(e.label)}](${e.url})` : cell(e.label)));
    const notes: string[] = [];
    if (c.staleReason) notes.push(`stale: ${c.staleReason}`);
    if (c.visual && !opts.hasScreenshot(c)) notes.push('no browser screenshot');
    if (c.result === 'accepted_manually') notes.push(`accepted by ${c.manualBy}: ${c.manualReason}`);
    lines.push(
      `| ${c.id} | ${cell(c.behavior)} | ${ICON[c.result]} ${RESULT_LABEL[c.result]}${notes.length ? ` <br><sub>${cell(notes.join('; '))}</sub>` : ''} | ${ev.join('<br>') || '—'} | ${c.checkedRevision ? '`' + c.checkedRevision.slice(0, 7) + '`' : '—'} |`,
    );
  }
  return lines.join('\n');
}
