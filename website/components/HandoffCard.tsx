'use client';

import { useEffect, useState } from 'react';

const ASK = 'Launch the winter collection: a 30-second video, an Instagram poster and the blog post.';
const REPLY = 'Splitting this between Max, Ruby and Ella. I will bring back anything that needs you.';
const HANDOFFS = [
  { who: 'Max', role: 'Motion', color: '#facc15', job: '30 s launch video' },
  { who: 'Ruby', role: 'Brand', color: '#fb923c', job: 'Instagram poster' },
  { who: 'Ella', role: 'Writer', color: '#2dd4bf', job: 'Blog post' }
];

/** Hero card: the owner asks once, the studio manager hands the pieces out, each one finishes. Loops. */
export default function HandoffCard() {
  const [chars, setChars] = useState(0);
  const [step, setStep] = useState(0); // 0 typing · 1 reply · 2..4 hand-offs · 5..7 done

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setChars(ASK.length); setStep(7); return; }
    let timers: number[] = [];
    const run = () => {
      timers.forEach(clearTimeout); timers = [];
      setChars(0); setStep(0);
      const start = 1300;
      for (let i = 1; i <= ASK.length; i++) timers.push(window.setTimeout(() => setChars(i), start + i * 24));
      const typed = start + ASK.length * 24;
      [500, 1300, 1700, 2100, 3900, 4700, 5400].forEach((d, k) => timers.push(window.setTimeout(() => setStep(k + 1), typed + d)));
      timers.push(window.setTimeout(run, typed + 10500));
    };
    run();
    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <div className="ticket handoff" aria-hidden="true">
      <div className="hf__you">
        <p>{ASK.slice(0, chars)}<span className={`caret${chars >= ASK.length ? ' is-done' : ''}`} /></p>
      </div>
      <div className={`hf__wing${step >= 1 ? ' is-on' : ''}`}>
        <span className="hf__av"><svg viewBox="0 0 120 88" width="14" height="11"><path fill="#fff" d="M0 73.5C11.2 53.5 29.4 35.1 53.6 24.5C63.5 20.1 76.1 15.7 120 0L102.2 26.2C82.1 32.5 61.1 38.4 47.1 44.3C33.6 50 22.1 58 13.1 68C24.9 59.2 38.7 51.4 54.7 45.6C66.8 41.2 82.6 37.1 112.5 30.5L96.2 50.2C80.4 53.2 65.8 55.2 51.2 58.4C38.2 61.2 25.9 66.7 15.6 74.5C29.5 67.8 46.7 62.7 64.4 60.4L109.8 55.3L84.4 77.9L29.9 78.1L22.2 87.8H4.3Q0 87.8 0 83.4Z" /></svg></span>
        <div><b>Wing</b><p>{REPLY}</p></div>
      </div>
      <ul className="hf__list">
        {HANDOFFS.map((h, i) => {
          const shown = step >= 2 + i;
          const done = step >= 5 + i;
          return (
            <li key={h.who} className={`${shown ? 'is-on' : ''}${done ? ' is-done' : ''}`} style={{ ['--c' as string]: h.color }}>
              <svg className="env" viewBox="0 0 22 15" width="16" height="11"><rect x=".8" y=".8" width="20.4" height="13.4" rx="2" /><path d="M1 1.5 11 8.5 21 1.5" /></svg>
              <b>{h.who}</b><span className="hf__role">{h.role}</span><span className="hf__job">{h.job}</span>
              <em>{done ? 'Ready for you' : 'Working'}</em>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
