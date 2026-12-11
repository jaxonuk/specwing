'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NAV } from '@/lib/content';
import ThemeToggle from '@/components/ThemeToggle';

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
          <img className="only-light" src="/assets/lockup-ink.svg" alt="Specwing" width={147} height={24} />
          <img className="only-dark" src="/assets/lockup-light.svg" alt="Specwing" width={147} height={24} />
        </Link>
        <div className="nav__links" id="nav-links">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={isActive(n.href) ? 'is-active' : undefined} aria-current={isActive(n.href) && !n.href.startsWith('/#') ? 'page' : undefined}>
              {n.label}
            </Link>
          ))}
        </div>
        <ThemeToggle />
        <Link href="/#download" className="btn btn--primary btn--sm nav__cta" aria-label="Download">
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></svg>
          <span className="nav__cta-label">Download</span>
        </Link>
        <button type="button" className="nav__menu" aria-expanded={open} aria-controls="nav-links" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((o) => !o)}>
          <span /><span />
        </button>
      </nav>
      <div className="nav__progress" aria-hidden="true"><span ref={barRef} /></div>
    </header>
  );
}
