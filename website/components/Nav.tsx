'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NAV } from '@/lib/content';
import { DOWNLOADS } from '@/lib/site';

export default function Nav() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [section, setSection] = useState('');
  const [open, setOpen] = useState(false);
  const barRef = useRef<HTMLSpanElement>(null);

  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => {
    const on = () => {
      const y = window.scrollY, max = document.documentElement.scrollHeight - window.innerHeight;
      setScrolled(y > 8);
      if (barRef.current) barRef.current.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
    };
    window.addEventListener('scroll', on, { passive: true }); on();
    let io: IntersectionObserver | undefined;
    if (pathname === '/') {
      io = new IntersectionObserver(
        (es) => es.forEach((e) => { if (e.isIntersecting) setSection('/#' + e.target.id); }),
        { rootMargin: '-45% 0px -50% 0px' }
      );
      NAV.filter((n) => n.href.startsWith('/#')).forEach((n) => { const s = document.getElementById(n.href.slice(2)); if (s) io!.observe(s); });
    } else setSection('');
    return () => { window.removeEventListener('scroll', on); io?.disconnect(); };
  }, [pathname]);

  const isActive = (href: string) => (href.startsWith('/#') ? section === href : pathname.startsWith(href));

  return (
    <header className={`nav${scrolled ? ' is-scrolled' : ''}${open ? ' is-open' : ''}`}>
      <nav className="wrap nav__row" aria-label="Main">
        <Link href="/" className="nav__logo" aria-label="Specwing home">
          <img src="/assets/lockup.svg" alt="Specwing" width={147} height={24} />
        </Link>
        <div className="nav__links" id="nav-links">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={isActive(n.href) ? 'is-active' : undefined} aria-current={isActive(n.href) && !n.href.startsWith('/#') ? 'page' : undefined}>
              {n.label}
            </Link>
          ))}
          <a href={DOWNLOADS.releases.replace('/releases', '')} className="nav__gh" aria-label="Specwing on GitHub">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" /></svg>
            <span>GitHub</span>
          </a>
        </div>
        <Link href="/#download" className="btn btn--primary btn--sm nav__cta">
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></svg>
          Download
        </Link>
        <button type="button" className="nav__menu" aria-expanded={open} aria-controls="nav-links" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((o) => !o)}>
          <span /><span />
        </button>
      </nav>
      <div className="nav__progress" aria-hidden="true"><span ref={barRef} /></div>
    </header>
  );
}
