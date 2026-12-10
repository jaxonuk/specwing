// Isometric drawing helpers for the office. Grid units on the floor (x runs down-right, y runs down-left), z in pixels.
import type { ReactNode } from 'react';

export const TW = 64; // tile width on screen
export const TH = 32; // tile height on screen

export function iso(x: number, y: number, z = 0): [number, number] {
  return [(x - y) * (TW / 2), (x + y) * (TH / 2) - z];
}

export const pts = (list: [number, number, number][]) => list.map(([x, y, z]) => iso(x, y, z).join(',')).join(' ');

export function shade(hex: string, f: number) {
  const n = parseInt(hex.replace('#', ''), 16);
  const c = (s: number) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * f)));
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
}

/** A solid box: top, right (x+w) face and left (y+d) face. */
export function IsoBox(props: {
  x: number; y: number; z?: number; w: number; d: number; h: number; color: string; className?: string; topColor?: string; opacity?: number; stroke?: string;
}) {
  const { x, y, w, d, h, color } = props;
  const z = props.z ?? 0;
  const top = pts([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]]);
  const right = pts([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]]);
  const left = pts([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]]);
  const st = props.stroke ?? 'rgba(0,0,0,0.18)';
  return (
    <g className={props.className} opacity={props.opacity}>
      <polygon points={left} fill={shade(color, 0.78)} stroke={st} strokeWidth={0.6} />
      <polygon points={right} fill={shade(color, 0.62)} stroke={st} strokeWidth={0.6} />
      <polygon points={top} fill={props.topColor ?? color} stroke={st} strokeWidth={0.6} />
    </g>
  );
}

/** A flat tile on the floor. */
export function IsoTile({ x, y, w, d, fill, stroke, z = 0, className }: { x: number; y: number; w: number; d: number; fill: string; stroke?: string; z?: number; className?: string }) {
  return <polygon className={className} points={pts([[x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z]])} fill={fill} stroke={stroke ?? 'none'} strokeWidth={1} />;
}

// Affine maps from a flat 2D drawing onto the three visible planes.
const K = 0.894; // cos(atan(0.5))
const S = 0.447;
/** Lying on the floor, text running along +x. */
export function OnFloor({ x, y, z = 0, children }: { x: number; y: number; z?: number; children: ReactNode }) {
  const [cx, cy] = iso(x, y, z);
  return <g transform={`matrix(${K},${S},${-K},${S},${cx},${cy})`}>{children}</g>;
}
/** On the back-left wall (x = 0), reading left to right (towards y = 0). */
export function OnLeftWall({ y, z, children }: { y: number; z: number; children: ReactNode }) {
  const [cx, cy] = iso(0, y, z);
  return <g transform={`matrix(${K},${-S},0,1,${cx},${cy})`}>{children}</g>;
}
/** On the back-right wall (y = 0), running along +x. */
export function OnRightWall({ x, z, children }: { x: number; z: number; children: ReactNode }) {
  const [cx, cy] = iso(x, 0, z);
  return <g transform={`matrix(${K},${S},0,1,${cx},${cy})`}>{children}</g>;
}
