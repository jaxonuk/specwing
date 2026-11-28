'use client';

import { useEffect, useRef } from 'react';

/**
 * Fixed page background:
 *  - aurora: four blurred brand-colour blobs drifting slowly and shifting with scroll
 *  - a faint engineering grid that pans
 *  - streamlines: short light trails flowing up-right like air over the wing, bending around the pointer
 *  - film grain to keep the gradients from banding
 */
export default function Backdrop() {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const root = rootRef.current!;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // scroll progress drives the aurora position
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        root.style.setProperty('--p', String(max > 0 ? window.scrollY / max : 0));
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    if (reduce) return () => window.removeEventListener('scroll', onScroll);

    const cvs = canvasRef.current!;
    const ctx = cvs.getContext('2d')!;
    let W = 0, H = 0, run = true, t = 0, mx = -1e4, my = -1e4, lastY = window.scrollY, boost = 0;
    type P = { x: number; y: number; s: number; len: number; a: number; w: number; ph: number; life: number; hue: number };
    const parts: P[] = [];
    const N = window.innerWidth < 700 ? 40 : 85;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = window.innerWidth; H = window.innerHeight;
      cvs.width = W * dpr; cvs.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const spawn = (p: P, fresh: boolean) => {
      p.x = fresh ? Math.random() * W : -60 + Math.random() * W * 0.7;
      p.y = fresh ? Math.random() * H : H * (0.3 + Math.random() * 0.9);
      p.s = 0.45 + Math.random() * 1.2;
      p.len = 40 + Math.random() * 110;
      p.a = 0.06 + Math.random() * 0.3;
      p.w = Math.random() < 0.1 ? 1.6 : 0.8;
      p.ph = Math.random() * 6.28;
      p.life = 0;
      p.hue = Math.random() < 0.18 ? 1 : 0;
      return p;
    };
    resize();
    for (let i = 0; i < N; i++) parts.push(spawn({} as P, true));

    const onMove = (e: PointerEvent) => { mx = e.clientX; my = e.clientY; };
    const onLeave = () => { mx = my = -1e4; };
    const onVis = () => { if (!document.hidden && run) requestAnimationFrame(loop); };
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    document.addEventListener('visibilitychange', onVis);

    function loop() {
      if (!run || document.hidden) return;
      t += 0.016;
      const dy = Math.abs(window.scrollY - lastY); lastY = window.scrollY;
      boost += (Math.min(dy, 60) / 60 - boost) * 0.08;   // scrolling makes the wind pick up
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        let ang = -0.6 + 0.22 * Math.sin(p.x * 0.004 + t * 0.6 + p.ph) + 0.1 * Math.cos(p.y * 0.006 - t * 0.4);
        const ddx = p.x - mx, ddy = p.y - my, d2 = ddx * ddx + ddy * ddy;
        if (d2 < 36000) ang -= 0.55 * (1 - d2 / 36000) * Math.sign(ddy || 1);
        const sp = p.s * (2 + boost * 5);
        const vx = Math.cos(ang), vy = Math.sin(ang);
        p.x += vx * sp; p.y += vy * sp; p.life += 0.012;
        const a = Math.min(1, p.life) * p.a * (1 + boost * 0.6);
        const L = p.len * (1 + boost * 0.8);
        const ex = p.x - vx * L, ey = p.y - vy * L;
        const g = ctx.createLinearGradient(ex, ey, p.x, p.y);
        g.addColorStop(0, 'rgba(76,111,255,0)');
        g.addColorStop(1, p.hue ? `rgba(160,140,255,${a})` : `rgba(150,172,255,${a})`);
        ctx.strokeStyle = g; ctx.lineWidth = p.w; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(p.x, p.y); ctx.stroke();
        if (p.x > W + 80 || p.y < -80) spawn(p, false);
      }
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);

    return () => {
      run = false;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return (
    <div className="backdrop" ref={rootRef} aria-hidden="true">
      <div className="aurora">
        <span className="blob blob--1" />
        <span className="blob blob--2" />
        <span className="blob blob--3" />
        <span className="blob blob--4" />
      </div>
      <div className="grid" />
      <canvas className="streams" ref={canvasRef} />
      <div className="grain" />
      <div className="vignette" />
    </div>
  );
}
