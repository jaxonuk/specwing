'use client';

import { useEffect, useRef, useState } from 'react';
import SplitHeading from './SplitHeading';

export default function Film() {
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  const play = () => {
    const v = videoRef.current!;
    setPlaying(true);
    v.controls = true; v.muted = false;
    v.play().catch(() => { v.muted = true; v.play(); });
  };

  useEffect(() => {
    const v = videoRef.current!, stage = stageRef.current!, frame = frameRef.current!;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ended = () => { setPlaying(false); v.controls = false; v.currentTime = 0; };
    v.addEventListener('ended', ended);
    const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting && !v.paused) v.pause(); }, { threshold: 0.2 });
    io.observe(v);

    // "Watch the film" links anywhere on the page
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-play]'));
    const go = (e: Event) => {
      e.preventDefault();
      document.getElementById('film')!.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      setTimeout(play, reduce ? 0 : 700);
    };
    links.forEach((a) => a.addEventListener('click', go));

    // frame tilts from 3D to flat as it scrolls in
    let tick = false;
    const fx = () => {
      tick = false;
      const r = stage.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, 1 - (r.top - window.innerHeight * 0.15) / (window.innerHeight * 0.75)));
      const k = 1 - Math.pow(1 - p, 3);
      frame.style.transform = `rotateX(${(1 - k) * 22}deg) scale(${0.88 + 0.12 * k}) translateY(${(1 - k) * 40}px)`;
      frame.style.opacity = String(0.35 + 0.65 * k);
    };
    const on = () => { if (!tick) { tick = true; requestAnimationFrame(fx); } };
    if (!reduce) { window.addEventListener('scroll', on, { passive: true }); fx(); }

    return () => {
      v.removeEventListener('ended', ended); io.disconnect();
      links.forEach((a) => a.removeEventListener('click', go));
      window.removeEventListener('scroll', on);
    };
  }, []);

  return (
    <section className={`film wrap${playing ? ' is-playing' : ''}`} id="film">
      <div className="film__head">
        <SplitHeading text="Ticket to proof in 48 seconds." />
        <p className="lead reveal">Watch one sentence become a change with four verified criteria. The failed check and the repair are part of the show.</p>
      </div>
      <div className="film__stage" ref={stageRef}>
        <div className="film__glow" aria-hidden="true" />
        <div className="film__frame" ref={frameRef}>
          <div className="chrome" aria-hidden="true"><span /><span /><span /><em>Specwing Desktop</em></div>
          <div className="film__media">
            <video ref={videoRef} preload="metadata" playsInline poster="/video/poster.jpg" aria-label="Specwing product film, 48 seconds, with piano music">
              <source src="/video/specwing-ad.mp4" type="video/mp4" />
            </video>
            <button className="film__play" type="button" aria-label="Play the Specwing film with sound" onClick={play}>
              <span className="film__ring" />
              <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z" /></svg>
            </button>
            <div className="film__meta"><span>0:48</span><span>Sound on</span></div>
          </div>
        </div>
      </div>
    </section>
  );
}
