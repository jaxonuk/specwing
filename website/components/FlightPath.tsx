import { ROUTE } from '@/lib/content';

const motion = { dur: '7s', repeatCount: 'indefinite', calcMode: 'linear', keyPoints: '0;0.74;0.74;1;1', keyTimes: '0;0.55;0.78;0.96;1' } as const;

/** A ticket's route: criteria → worktree → checks (fail, repair, pass) → tested PR. Drawn when scrolled into view. */
export default function FlightPath() {
  return (
    <div className="flight reveal">
      <svg role="img" aria-label="A ticket travels to acceptance criteria, an isolated worktree and your checks. The first revision fails, Specwing repairs it, the second passes, and a tested pull request comes out." viewBox="0 0 1200 360">
        <defs>
          <linearGradient id="routeGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#6B7CFF" />
            <stop offset=".7" stopColor="#4C6FFF" />
            <stop offset="1" stopColor="#A9B9FF" />
          </linearGradient>
        </defs>
        <g stroke="#4C6FFF" strokeOpacity=".16" fill="none">
          <path d="M0 340 C200 330 380 250 620 205 S1000 120 1200 96" />
          <path d="M0 310 C190 300 360 210 600 178 S980 96 1200 70" />
          <path d="M0 272 C220 262 400 180 640 128 S1010 52 1200 30" />
        </g>
        <path id="route" d={ROUTE} fill="none" stroke="#353A44" strokeWidth="2" />
        <path className="flight__route" d={ROUTE} fill="none" stroke="url(#routeGrad)" strokeWidth="2.5" strokeLinecap="round" />
        <g>
          <g className="node" style={{ ['--i' as string]: 0 }}><circle cx="40" cy="300" r="9" /><text x="40" y="335" className="t1">Ticket</text><text x="40" y="270" className="t2">Hide sold-out sizes</text></g>
          <g className="node" style={{ ['--i' as string]: 1 }}><circle cx="330" cy="230" r="9" /><text x="330" y="265" className="t1">Acceptance criteria</text><text x="330" y="200" className="t2">4 observable behaviors</text></g>
          <g className="node" style={{ ['--i' as string]: 2 }}><circle cx="600" cy="155" r="9" /><text x="600" y="190" className="t1">Isolated worktree</text><text x="600" y="125" className="t2 mono">specwing/hide-sold-out</text></g>
          <g className="node" style={{ ['--i' as string]: 3 }}>
            <circle cx="860" cy="120" r="11" />
            <circle className="st-fail" cx="860" cy="120" r="11" />
            <circle className="st-pass" cx="860" cy="120" r="11" />
            <text x="860" y="158" className="t1">Your checks</text>
            <text className="t2 st-fail tx-fail" x="860" y="90">browser check failed · repairing</text>
            <text className="t2 st-pass tx-pass" x="860" y="90">4 of 4 verified at ef63752</text>
          </g>
          <g className="node" style={{ ['--i' as string]: 4 }}>
            <g className="pr"><circle cx="1160" cy="60" r="22" className="pr__halo" /><circle cx="1160" cy="60" r="11" className="pr__core" /></g>
            <text x="1160" y="104" className="t1 end">Tested pull request</text>
            <text x="1160" y="124" className="t2 end">with an acceptance record</text>
          </g>
        </g>
        <g className="flight__dot">
          <circle r="16" fill="#4C6FFF" fillOpacity=".25"><animateMotion {...motion}><mpath href="#route" /></animateMotion></circle>
          <circle r="6" fill="#F4F6FA"><animateMotion {...motion}><mpath href="#route" /></animateMotion></circle>
        </g>
      </svg>
    </div>
  );
}
