'use client';

import { useEffect, useRef } from 'react';
import { WING_PATH } from '@/lib/content';

/** The Specwing mark: outline draws in, fills cobalt, then each vane lights in turn — three agents, one root. */
export default function Wing({ children }: { children?: React.ReactNode }) {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const el = ref.current!;
    if (!window.matchMedia('(pointer: fine)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const move = (e: PointerEvent) => {
      const x = e.clientX / window.innerWidth - 0.5, y = e.clientY / window.innerHeight - 0.5;
      el.style.transform = `perspective(900px) rotateY(${x * 16}deg) rotateX(${-y * 12}deg) translate3d(${x * 16}px, ${y * 12}px, 0)`;
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, []);

  return (
    <div className="hero__mark">
      <div className="hero__beams" aria-hidden="true" />
      <svg viewBox="-60 -60 240 208" className="wing" ref={ref} aria-hidden="true">
        <defs>
          <radialGradient id="halo" cx="50%" cy="55%" r="50%">
            <stop offset="0%" stopColor="#4C6FFF" stopOpacity=".6" />
            <stop offset="100%" stopColor="#4C6FFF" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="wingFill" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#3D5BF0" />
            <stop offset=".55" stopColor="#4C6FFF" />
            <stop offset="1" stopColor="#8EA4FF" />
          </linearGradient>
          <linearGradient id="sheen" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset=".5" stopColor="#fff" stopOpacity=".6" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <clipPath id="v1"><polygon points="-10,-10 130,-10 130,13 -10,79" /></clipPath>
          <clipPath id="v2"><polygon points="-10,74 120,17.5 130,41 -10,82" /></clipPath>
          <clipPath id="v3"><polygon points="-10,80 130,40 130,98 -10,98" /></clipPath>
          <clipPath id="wclip"><path id="wingPath" d={WING_PATH} /></clipPath>
        </defs>
        <ellipse className="wing__halo" cx="62" cy="50" rx="110" ry="88" fill="url(#halo)" />
        <g className="wing__air" stroke="#8FA6FF" strokeWidth=".7" fill="none">
          <path d="M-60 120 C 0 96, 60 40, 180 -20" />
          <path style={{ animationDelay: '-.8s' }} d="M-60 138 C 10 110, 80 66, 190 10" />
          <path style={{ animationDelay: '-1.6s' }} d="M-50 150 C 20 126, 100 90, 200 40" />
          <path style={{ animationDelay: '-.4s' }} d="M-60 96 C -10 80, 40 20, 150 -50" />
          <path style={{ animationDelay: '-2s' }} d="M-40 160 C 40 140, 120 112, 210 76" />
          <path style={{ animationDelay: '-1.2s' }} d="M-60 80 C -20 60, 20 0, 110 -60" />
        </g>
        <path className="wing__outline" d={WING_PATH} />
        <g clipPath="url(#wclip)">
          <rect className="wing__sheen" x="-60" y="-40" width="60" height="180" fill="url(#sheen)" />
        </g>
        <g fill="#D3DCFF">
          <path className="wing__vane" clipPath="url(#v1)" style={{ ['--vd' as string]: '0s' }} d={WING_PATH} />
          <path className="wing__vane" clipPath="url(#v2)" style={{ ['--vd' as string]: '1.2s' }} d={WING_PATH} />
          <path className="wing__vane" clipPath="url(#v3)" style={{ ['--vd' as string]: '2.4s' }} d={WING_PATH} />
        </g>
      </svg>
      {children}
    </div>
  );
}
