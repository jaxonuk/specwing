'use client';

import { useEffect, useState } from 'react';

const TEXT = 'Customers can add sold-out sizes to their cart. Fix the size picker and the cart check.';
const STAGES = [
  { label: 'Assigned to Analyst', tone: 'idle' },
  { label: 'Writing 4 acceptance criteria', tone: 'run' },
  { label: 'Browser check failed · repairing', tone: 'fail' },
  { label: 'Delivered · 4 of 4 verified', tone: 'pass' }
] as const;

/** Floating ticket in the hero: the request types itself, then walks through the pipeline. Loops. */
export default function TicketCard() {
  const [chars, setChars] = useState(0);
  const [stage, setStage] = useState(-1);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setChars(TEXT.length); setStage(3); return; }
    let timers: number[] = [];
    const run = () => {
      timers.forEach(clearTimeout); timers = [];
      setChars(0); setStage(-1);
      const start = 1400;
      for (let i = 1; i <= TEXT.length; i++) timers.push(window.setTimeout(() => setChars(i), start + i * 28));
      const typed = start + TEXT.length * 28;
      [400, 1700, 3300, 5200].forEach((d, k) => timers.push(window.setTimeout(() => setStage(k), typed + d)));
      timers.push(window.setTimeout(run, typed + 9500));
    };
    run();
    return () => timers.forEach(clearTimeout);
  }, []);

  const s = stage >= 0 ? STAGES[stage] : null;
  const pct = stage < 0 ? 0 : [18, 45, 70, 100][stage];

  return (
    <div className="ticket" aria-hidden="true">
      <div className="ticket__top">
        <span className="ticket__id">SW-128</span>
        <span className="ticket__title">Hide sold-out sizes</span>
      </div>
      <p className="ticket__text">
        {TEXT.slice(0, chars)}
        <span className={`caret${chars >= TEXT.length ? ' is-done' : ''}`} />
      </p>
      <div className="ticket__bar"><span style={{ transform: `scaleX(${pct / 100})` }} className={s ? `is-${s.tone}` : ''} /></div>
      <div className={`ticket__status${s ? ` is-${s.tone}` : ''}`} key={stage}>
        <i />{s ? s.label : 'Waiting for Assign'}
      </div>
    </div>
  );
}
