// A seated office member, seen from behind at their desk (feet at 0,0). Drawn in SVG so it scales with the office.
import type { AgentProfile } from '../../../shared/api';
import { SKINS, HAIRS } from '../views/pixel';
import { shade } from './iso';

export type Pose = 'working' | 'waiting' | 'idle' | 'paused';

export function Avatar({ profile, shirt, pose, facing = 'back' }: { profile: AgentProfile; shirt: string; pose: Pose; facing?: 'back' | 'front' }) {
  const skin = SKINS[profile.skin % SKINS.length]!;
  const hair = HAIRS[profile.hair % HAIRS.length]!;
  const style = profile.hairStyle % 4;
  const front = facing === 'front';
  return (
    <g className={`av av-${pose}`}>
      <ellipse cx={0} cy={0} rx={13} ry={5} fill="rgba(0,0,0,0.22)" />
      {/* chair */}
      <rect x={-11} y={-20} width={22} height={18} rx={5} fill="#2a2f3a" />
      <rect x={-2} y={-3} width={4} height={4} fill="#1d2129" />
      <g className="av-body">
        {/* torso */}
        <path d="M-10 -14 Q-11 -30 0 -31 Q11 -30 10 -14 Z" fill={shirt} />
        <path d="M-10 -14 Q0 -11 10 -14 L10 -16 Q0 -13 -10 -16 Z" fill={shade(shirt, 0.7)} />
        {/* arms reach to the desk */}
        <g className="av-arms">
          <path d="M-10 -26 Q-15 -22 -12 -17" stroke={shade(shirt, 0.85)} strokeWidth={5} strokeLinecap="round" fill="none" />
          <path d="M10 -26 Q15 -22 12 -17" stroke={shade(shirt, 0.85)} strokeWidth={5} strokeLinecap="round" fill="none" />
        </g>
        {/* neck and head */}
        <rect x={-3} y={-35} width={6} height={5} fill={shade(skin, 0.85)} />
        <circle cx={0} cy={-42} r={9} fill={skin} />
        {front && (
          <g>
            <circle cx={-3.2} cy={-42} r={1.2} fill="#1b1f26" />
            <circle cx={3.2} cy={-42} r={1.2} fill="#1b1f26" />
            <path d="M-2.5 -38 Q0 -36.5 2.5 -38" stroke="#1b1f26" strokeWidth={1} fill="none" strokeLinecap="round" />
          </g>
        )}
        {style === 3 ? (
          <g>
            <path d="M-9.5 -43 Q-9 -53 0 -53 Q9 -53 9.5 -43 Z" fill={shirt} />
            <rect x={-10} y={-45} width={20} height={3} rx={1.5} fill={shade(shirt, 0.7)} />
          </g>
        ) : front ? (
          <path d={style === 1 ? 'M-9.5 -40 Q-11 -53 0 -52.5 Q11 -53 9.5 -40 L9.5 -30 L7 -30 L7 -45 Q0 -48 -7 -45 L-7 -30 L-9.5 -30 Z' : 'M-9.5 -42 Q-10 -53 0 -52.5 Q10 -53 9.5 -42 Q7 -47 0 -47 Q-7 -47 -9.5 -42 Z'} fill={hair} />
        ) : (
          <path d={style === 1 ? 'M-9.6 -42 Q-10 -53 0 -52.5 Q10 -53 9.6 -42 L9.6 -31 Q0 -28 -9.6 -31 Z' : style === 2 ? 'M-9.6 -40 Q-10 -51 -6 -54 L-3 -50 L0 -55 L3 -50 L6 -54 Q10 -51 9.6 -40 Q0 -35 -9.6 -40 Z' : 'M-9.6 -41 Q-10 -53 0 -52.5 Q10 -53 9.6 -41 Q0 -36 -9.6 -41 Z'} fill={hair} />
        )}
      </g>
      {pose === 'waiting' && (
        <g className="av-bubble" transform="translate(14,-62)">
          <rect x={-9} y={-11} width={18} height={18} rx={9} fill="var(--amber)" />
          <path d="M-3 7 L0 12 L3 7 Z" fill="var(--amber)" />
          <text x={0} y={3} textAnchor="middle" fontSize={13} fontWeight={700} fill="#1b1f26">?</text>
        </g>
      )}
      {pose === 'paused' && <text x={14} y={-56} fontSize={11} fill="var(--of-muted)">zz</text>}
    </g>
  );
}
