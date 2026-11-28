'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/** Page-wide progressive enhancement for server-rendered markup:
 *  scroll reveals (.reveal), magnetic buttons (.magnetic), card spotlights (.card) and parallax ([data-speed]). */
export default function Effects() {
  const pathname = usePathname();
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fine = window.matchMedia('(pointer: fine)').matches;
    const cleanups: Array<() => void> = [];

    const io = new IntersectionObserver(
      (es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }),
      { threshold: 0.15, rootMargin: '0px 0px -60px 0px' }
    );
    document.querySelectorAll('.reveal').forEach((el) => io.observe(el));
    cleanups.push(() => io.disconnect());

    if (fine && !reduce) {
      document.querySelectorAll<HTMLElement>('.magnetic').forEach((b) => {
        const move = (e: PointerEvent) => {
          const r = b.getBoundingClientRect();
          b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.18}px, ${(e.clientY - r.top - r.height / 2) * 0.28}px)`;
        };
        const leave = () => { b.style.transform = ''; };
        b.addEventListener('pointermove', move); b.addEventListener('pointerleave', leave);
        cleanups.push(() => { b.removeEventListener('pointermove', move); b.removeEventListener('pointerleave', leave); });
      });
      document.querySelectorAll<HTMLElement>('.card').forEach((c) => {
        const move = (e: PointerEvent) => {
          const r = c.getBoundingClientRect();
          c.style.setProperty('--mx', `${e.clientX - r.left}px`);
          c.style.setProperty('--my', `${e.clientY - r.top}px`);
        };
        c.addEventListener('pointermove', move);
        cleanups.push(() => c.removeEventListener('pointermove', move));
      });
    }

    if (!reduce) {
      const els = Array.from(document.querySelectorAll<HTMLElement>('[data-speed]'));
      let tick = false;
      const fx = () => {
        tick = false;
        els.forEach((el) => {
          const r = el.getBoundingClientRect();
          const c = r.top + r.height / 2 - window.innerHeight / 2;
          el.style.translate = `0 ${c * parseFloat(el.dataset.speed || '0')}px`;
        });
      };
      const on = () => { if (!tick) { tick = true; requestAnimationFrame(fx); } };
      window.addEventListener('scroll', on, { passive: true }); fx();
      cleanups.push(() => window.removeEventListener('scroll', on));
    }
    return () => cleanups.forEach((f) => f());
  }, [pathname]);
  return null;
}
