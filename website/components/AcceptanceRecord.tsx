'use client';

import { useEffect, useRef, useState } from 'react';
import { CRITERIA } from '@/lib/content';

type S = 'wait' | 'run' | 'pass';

/** Plays through the criteria once when scrolled into view: waiting → verifying → passed. */
export default function AcceptanceRecord() {
  const ref = useRef<HTMLDivElement>(null);
  const [states, setStates] = useState<S[]>(CRITERIA.map(() => 'wait'));

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setStates(CRITERIA.map(() => 'pass')); return; }
    const timers: number[] = [];
    const set = (i: number, s: S) => setStates((p) => p.map((x, k) => (k === i ? s : x)));
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      CRITERIA.forEach((_, i) => {
        timers.push(window.setTimeout(() => set(i, 'run'), 500 + i * 650));
        timers.push(window.setTimeout(() => set(i, 'pass'), 1300 + i * 650));
      });
    }, { threshold: 0.45 });
    io.observe(ref.current!);
    return () => { io.disconnect(); timers.forEach(clearTimeout); };
  }, []);

  const done = states.filter((s) => s === 'pass').length;
  const all = done === CRITERIA.length;
  const label = { wait: 'Waiting', run: 'Verifying', pass: 'Passed' } as const;

  return (
    <div className="record reveal" ref={ref}>
      <div className="record__head">
        <span className="record__title">Hide sold-out sizes</span>
        <span className={`badge${all ? ' is-done' : ''}`}>{all ? 'Delivered' : 'Verifying'}</span>
        <span className="record__count" aria-live="polite"><b>{done}</b> of {CRITERIA.length} verified</span>
      </div>
      <p className="record__sub">Base <code>10a6403</code> to candidate <code>ef63752</code> · deliver to staging</p>
      <ol className="record__list">
        {CRITERIA.map((c, i) => (
          <li key={c.id} className={`is-${states[i]}`}>
            <span className="ac">{c.id}</span>
            <div>
              <b>{c.text}</b>
              <span className="ev">
                <i className="state" aria-hidden="true" />
                <span className="lbl">{label[states[i]]}</span>
                <span className="evd">{c.evidence}</span>
                <code>ef63752</code>
              </span>
            </div>
          </li>
        ))}
      </ol>
      <div className="record__actions"><span>Copy GitHub Markdown</span><span>Export patch</span><span>Preview staging</span></div>
    </div>
  );
}
