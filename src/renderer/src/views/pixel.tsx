// Pixel-art sprites for the Studio office. Drawn as crisp SVG rectangles on a 12×18 grid,
// so they scale cleanly and need no image assets (the renderer CSP only allows self/data).
import type { AgentProfile } from '../../../shared/api';

export const SKINS = ['#f6d7b8', '#eebf94', '#d9a06b', '#b97c4f', '#8d5a36', '#5e3b22'];
export const HAIRS = ['#2b1d14', '#5a3720', '#a0612b', '#e3b25a', '#d4d4d4', '#c0392b', '#3b5bdb', '#8e44ad'];
export const HAIR_STYLES = ['Short', 'Long', 'Spiky', 'Cap'];

export function defaultProfile(seed: string): AgentProfile {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { title: '', skin: h % SKINS.length, hair: (h >> 3) % 6, hairStyle: (h >> 6) % 3 };
}

function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (s: number) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * f)));
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
}

type R = [number, number, number, number, string];

/** One agent sprite. `pose`: stand (idle), type (working at a desk), walk. `frame` alternates 0/1. */
export function PixelAgent({ profile, shirt, pose = 'stand', frame = 0, scale = 4 }: { profile: AgentProfile; shirt: string; pose?: 'stand' | 'type' | 'walk'; frame?: number; scale?: number }) {
  const skin = SKINS[profile.skin % SKINS.length]!;
  const hair = HAIRS[profile.hair % HAIRS.length]!;
  const shirtDark = shade(shirt, 0.72);
  const pants = '#2f3b52';
  const shoe = '#1a1a1f';
  const r: R[] = [];
  // legs
  const stride = pose === 'walk' ? (frame ? 1 : -1) : 0;
  r.push([3, 14, 2, 3 + (stride < 0 ? 0 : 0), pants], [7, 14, 2, 3, pants]);
  if (pose === 'walk') {
    r.push([3, 17 + (stride > 0 ? -1 : 0), 2, 1, shoe], [7, 17 + (stride < 0 ? -1 : 0), 2, 1, shoe]);
  } else r.push([3, 17, 2, 1, shoe], [7, 17, 2, 1, shoe]);
  // torso
  r.push([2, 9, 8, 5, shirt], [2, 13, 8, 1, shirtDark], [5, 9, 2, 1, '#f4f6fa']);
  // arms
  if (pose === 'type') {
    const up = frame ? 1 : 0;
    r.push([1, 9, 1, 3, shirt], [10, 9, 1, 3, shirt], [1, 12 - up, 2, 1, skin], [9, 11 + up, 2, 1, skin]);
  } else {
    const swing = pose === 'walk' ? (frame ? 1 : 0) : 0;
    r.push([1, 9, 1, 4, shirt], [10, 9, 1, 4, shirt], [1, 13 - swing, 1, 1, skin], [10, 12 + swing, 1, 1, skin]);
  }
  // neck & head
  r.push([5, 8, 2, 1, shade(skin, 0.85)], [3, 2, 6, 6, skin]);
  // face
  r.push([4, 5, 1, 1, '#1b1f26'], [7, 5, 1, 1, '#1b1f26'], [5, 7, 2, 1, shade(skin, 0.75)]);
  // hair
  const st = profile.hairStyle % HAIR_STYLES.length;
  if (st === 3) {
    r.push([3, 1, 6, 2, shirt], [8, 2, 3, 1, shirtDark], [2, 2, 1, 2, hair]);
  } else {
    r.push([3, 1, 6, 2, hair], [4, 0, 4, 1, hair], [2, 2, 1, 3, hair], [9, 2, 1, 3, hair]);
    if (st === 1) r.push([2, 5, 1, 4, hair], [9, 5, 1, 4, hair]);
    if (st === 2) r.push([3, 0, 1, 1, hair], [6, -1, 1, 1, hair], [8, 0, 1, 1, hair]);
  }
  return (
    <svg className="px-sprite" width={12 * scale} height={19 * scale} viewBox="0 -1 12 19" shapeRendering="crispEdges" aria-hidden="true">
      {r.map(([x, y, w, h, c], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={c} />)}
    </svg>
  );
}

/** Desk seen from the front: wood top, monitor back with a glowing edge when the agent works. */
export function PixelDesk({ on, accent, variant = 0 }: { on: boolean; accent: string; variant?: number }) {
  const r: R[] = [
    [0, 9, 30, 2, '#c98b4f'], [0, 11, 30, 1, '#8a5530'], [1, 12, 28, 6, '#a86b3a'], [1, 17, 28, 1, '#7a4a26'],
    [2, 18, 2, 3, '#6b4022'], [26, 18, 2, 3, '#6b4022'], [6, 13, 8, 4, '#8f5a2f'], [7, 14, 6, 1, '#c98b4f'],
    // monitor (back side, screen faces the agent)
    [8, 1, 14, 8, '#2b313c'], [9, 2, 12, 6, on ? shade(accent, 0.55) : '#1d2129'], [14, 9, 2, 1, '#2b313c'],
  ];
  if (variant % 3 === 0) r.push([24, 6, 3, 3, '#f4f6fa'], [27, 7, 1, 1, '#f4f6fa'], [24, 6, 3, 1, '#6b3f1f']);
  if (variant % 3 === 1) r.push([2, 5, 3, 4, '#3f8f4f'], [3, 4, 1, 1, '#57b86a'], [2, 8, 3, 1, '#b5651d']);
  if (variant % 3 === 2) r.push([23, 7, 5, 2, '#e8edf5'], [24, 6, 4, 1, '#d6dde9']);
  return (
    <svg className={`px-desk ${on ? 'on' : ''}`} width={30 * 4} height={21 * 4} viewBox="0 0 30 21" shapeRendering="crispEdges" aria-hidden="true">
      {r.map(([x, y, w, h, c], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={c} />)}
      {on && <rect x={9} y={2} width={12} height={6} fill={accent} opacity={0.35} className="px-glow" />}
    </svg>
  );
}

export function PixelPlant({ size = 4 }: { size?: number }) {
  const r: R[] = [[3, 0, 2, 2, '#57b86a'], [1, 1, 3, 3, '#3f8f4f'], [5, 1, 3, 3, '#3f8f4f'], [2, 3, 5, 3, '#2f7a3f'], [2, 6, 5, 4, '#b5651d'], [3, 9, 3, 1, '#7a4a26']];
  return <svg width={9 * size} height={10 * size} viewBox="0 0 9 10" shapeRendering="crispEdges" aria-hidden="true">{r.map(([x, y, w, h, c], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={c} />)}</svg>;
}

export function PixelSofa({ width = 40 }: { width?: number }) {
  return (
    <svg width={width * 4} height={10 * 4} viewBox={`0 0 ${width} 10`} shapeRendering="crispEdges" aria-hidden="true">
      <rect x={0} y={2} width={width} height={6} fill="#5b4b8a" /><rect x={0} y={0} width={width} height={3} fill="#6f5fa3" />
      <rect x={0} y={2} width={3} height={8} fill="#4a3c74" /><rect x={width - 3} y={2} width={3} height={8} fill="#4a3c74" />
      <rect x={3} y={7} width={width - 6} height={1} fill="#3d3163" />
    </svg>
  );
}

export function PixelCooler() {
  const r: R[] = [[2, 0, 6, 5, '#9fd3ff'], [3, 1, 4, 3, '#cfeaff'], [1, 5, 8, 10, '#e8edf5'], [1, 14, 8, 1, '#aab3c2'], [3, 8, 2, 1, '#4C6FFF'], [6, 8, 1, 1, '#ff6b6b']];
  return <svg width={40} height={60} viewBox="0 0 10 15" shapeRendering="crispEdges" aria-hidden="true">{r.map(([x, y, w, h, c], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={c} />)}</svg>;
}

export function PixelServer({ on }: { on: boolean }) {
  const r: R[] = [[0, 0, 10, 28, '#2b313c'], [1, 1, 8, 26, '#1d2129']];
  for (let i = 0; i < 6; i++) r.push([2, 3 + i * 4, 6, 2, '#3a414e']);
  return (
    <svg width={40} height={112} viewBox="0 0 10 28" shapeRendering="crispEdges" aria-hidden="true">
      {r.map(([x, y, w, h, c], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={c} />)}
      {Array.from({ length: 6 }, (_, i) => <rect key={`l${i}`} x={7} y={3 + i * 4} width={1} height={1} fill={on ? '#4cc38a' : '#555d6b'} className={on ? 'px-blink' : ''} style={{ animationDelay: `${i * 0.2}s` }} />)}
    </svg>
  );
}
