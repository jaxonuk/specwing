'use client';

import { useEffect, useRef, useState } from 'react';
import { NAV } from '@/lib/content';

export default function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState('');
  const barRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const on = () => {
      const y = window.scrollY, max = document.documentElement.scrollHeight - window.innerHeight;
      setScrolled(y > 8);
      if (barRef.current) barRef.current.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
    };
    window.addEventListener('scroll', on, { passive: true }); on();
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => { if (e.isIntersecting) setActive('#' + e.target.id); }),
      { rootMargin: '-45% 0px -50% 0px' }
    );
    NAV.forEach((n) => { const s = document.querySelector(n.href); if (s) io.observe(s); });
    return () => { window.removeEventListener('scroll', on); io.disconnect(); };
  }, []);

  return (
    <header className={`nav${scrolled ? ' is-scrolled' : ''}`}>
      <nav className="wrap nav__row" aria-label="Main">
        <a href="#top" className="nav__logo" aria-label="Specwing home">
          <img src="/assets/lockup.svg" alt="Specwing" width={147} height={24} />
        </a>
        <div className="nav__links">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className={active === n.href ? 'is-active' : undefined}>{n.label}</a>
          ))}
        </div>
        <a href="#download" className="btn btn--primary btn--sm">
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></svg>
          Download
        </a>
      </nav>
      <div className="nav__progress" aria-hidden="true"><span ref={barRef} /></div>
    </header>
  );
}
