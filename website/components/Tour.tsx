'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Shot from '@/components/Shot';
import { TOUR } from '@/lib/content';
import SplitHeading from './SplitHeading';

const DUR = 6000;

export default function Tour() {
  const [cur, setCur] = useState(0);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const [cycle, setCycle] = useState(0); // restarts the progress bar
  const secRef = useRef<HTMLElement>(null);
  const winRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const reduce = useRef(false);

  const select = useCallback((i: number) => { setCur(i); setCycle((c) => c + 1); }, []);

  useEffect(() => {
    reduce.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.35 });
    io.observe(secRef.current!);
    return () => io.disconnect();
  }, []);

  const running = inView && !paused && !reduce.current;
  useEffect(() => {
    if (!running) return;
    const id = setTimeout(() => select((cur + 1) % TOUR.length), DUR);
    return () => clearTimeout(id);
  }, [running, cur, cycle, select]);

  useEffect(() => {
    const w = winRef.current!;
    if (!window.matchMedia('(pointer: fine)').matches || reduce.current) return;
    const move = (e: PointerEvent) => {
      const r = w.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      w.style.transform = `perspective(1400px) rotateY(${x * 5}deg) rotateX(${-y * 4}deg)`;
    };
    const leave = () => { w.style.transform = ''; };
    w.addEventListener('pointermove', move); w.addEventListener('pointerleave', leave);
    return () => { w.removeEventListener('pointermove', move); w.removeEventListener('pointerleave', leave); };
  }, []);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const n = (cur + (e.key === 'ArrowRight' ? 1 : -1) + TOUR.length) % TOUR.length;
    select(n); btnRefs.current[n]?.focus();
  };
  const hold = { onPointerEnter: () => setPaused(true), onPointerLeave: () => setPaused(false), onFocus: () => setPaused(true), onBlur: () => setPaused(false) };
  const t = TOUR[cur];

  return (
    <section className="tour wrap" id="tour" ref={secRef}>
      <div>
        <SplitHeading text="A tour of the studio." />
        <p className="lead reveal">Describe the work and where it should land. Specwing runs everything after that and only interrupts you when a decision is genuinely yours.</p>
      </div>
      <div className={`tabs${running ? '' : ' is-paused'}`} role="tablist" aria-label="Product tour" onKeyDown={onKey} {...hold}>
        {TOUR.map((x, i) => (
          <button
            key={x.label} ref={(el) => { btnRefs.current[i] = el; }}
            type="button" role="tab" className="tab" id={`tab-${i}`}
            aria-selected={i === cur} aria-controls="tour-panel" tabIndex={i === cur ? 0 : -1}
            onClick={() => select(i)}
          >
            {x.label}
            {i === cur && <span key={cycle} className="tab__bar" style={{ animationDuration: `${DUR}ms` }} />}
          </button>
        ))}
      </div>
      <div className="tour__body" id="tour-panel" role="tabpanel" aria-labelledby={`tab-${cur}`}>
        <div className="tour__text" key={cur}>
          <h3>{t.title}</h3>
          <p>{t.body}</p>
          <p className="fine">Step {cur + 1} of {TOUR.length}</p>
        </div>
        <div className="window" ref={winRef} {...hold}>
          <div className="chrome" aria-hidden="true"><span /><span /><span /></div>
          <div className="window__shots">
            {TOUR.map((x, i) => (
              x.img.startsWith('/assets/app-')
                ? <Shot key={x.img} src={x.img} alt={i === cur ? x.alt : ''} width={x.w} height={x.h} className={i === cur ? 'is-on' : undefined} priority={i === 0} sizes="(max-width: 900px) 100vw, 760px" />
                : <Image key={x.img} src={x.img} alt={i === cur ? x.alt : ''} width={x.w} height={x.h} className={i === cur ? 'is-on' : undefined} priority={i === 0} sizes="(max-width: 900px) 100vw, 760px" />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
