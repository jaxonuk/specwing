import Shot from '@/components/Shot';
import Link from 'next/link';
import Wing from '@/components/Wing';
import HandoffCard from '@/components/HandoffCard';
import FlightPath from '@/components/FlightPath';
import Film from '@/components/Film';
import Tour from '@/components/Tour';
import AcceptanceRecord from '@/components/AcceptanceRecord';
import Faq from '@/components/Faq';
import SplitHeading from '@/components/SplitHeading';
import JsonLd from '@/components/JsonLd';
import { CASES, COMPARE, CUSTOMIZE, FAQ, PRINCIPLES, PROVIDERS, ROOMS, STEPS } from '@/lib/content';
import { BUILD, DOWNLOADS, SITE, SITE_URL, VERSION } from '@/lib/site';

export const metadata = {
  title: { absolute: 'Specwing Studio — Your AI team, in one studio' },
  alternates: { canonical: '/' }
};

const WinLogo = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M3 5.5 10.5 4.4v7.1H3zM11.5 4.3 21 3v8.5h-9.5zM3 12.5h7.5v7.1L3 18.5zM11.5 12.5H21V21l-9.5-1.3z" /></svg>
);

const icons = {
  shield: <><path d="M12 3 4 7v6c0 4 3.5 7 8 8 4.5-1 8-4 8-8V7z" /><path d="m9 12 2 2 4-4" /></>,
  branch: <><circle cx="6" cy="6" r="2.5" /><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="9" r="2.5" /><path d="M6 8.5v7" /><path d="M18 11.5c0 3-3 4-9 5.5" /></>,
  browser: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18" /><path d="m9 14 2 2 4-4" /></>
};

const ld = [
  {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Specwing Studio',
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Windows 11',
    softwareVersion: VERSION,
    description: SITE.description,
    url: SITE_URL,
    downloadUrl: DOWNLOADS.installer,
    image: `${SITE_URL}/assets/og.jpg`,
    screenshot: `${SITE_URL}/assets/app-studio.webp`,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', description: 'Free during the beta' }
  },
  {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
  },
  {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: 'Specwing in 48 seconds',
    description: 'A ticket becomes a tested change with an acceptance record.',
    thumbnailUrl: `${SITE_URL}/video/poster.jpg`,
    contentUrl: `${SITE_URL}/video/specwing-ad.mp4`,
    uploadDate: '2026-11-28',
    duration: 'PT48S'
  }
];

export default function Home() {
  return (
    <>
      <JsonLd data={ld} />
      {/* HERO */}
      <section className="hero wrap" id="top">
        <div className="hero__grid">
          <div className="hero__copy">
            <Link className="pill load" style={{ ['--d' as string]: '.1s' }} href="/#how">
              <span className="pill__tag">New</span>Specwing Studio: one manager, a whole AI team
            </Link>
            <h1 className="hero__title">
              <span className="line"><span>Tell one manager.</span></span>
              <span className="line"><span>Your whole team</span></span>
              <span className="line"><span className="shine">gets to work.</span></span>
            </h1>
            <p className="lead load" style={{ ['--d' as string]: '.55s' }}>
              Specwing Studio is an office of AI agents on your own computer. Say what you need in plain words. Wing, your studio manager, hands each piece to the right teammate and brings back only what needs your decision.
            </p>
            <div className="hero__ctas load" style={{ ['--d' as string]: '.7s' }}>
              <a href={DOWNLOADS.installer} className="btn btn--primary btn--lg magnetic"><WinLogo />Download free for Windows</a>
              <a href="#how" className="btn btn--ghost btn--lg">See how it works</a>
            </div>
            <p className="fine load" style={{ ['--d' as string]: '.85s' }}>Free during the beta · Windows 11 x64 · Uses your own Claude Code, Codex or Gemini sign-in</p>
          </div>
          <Wing><HandoffCard /></Wing>
          <figure className="shot shot--app hero__shot load" style={{ ['--d' as string]: '1s' }}>
            <Shot src="/assets/app-studio.webp" alt="Specwing Studio: an isometric office with a card over each department, the manager’s glass office in the middle and the Needs you board on the right" width={1600} height={1000} sizes="(max-width: 1200px) 100vw, 1160px" priority />
          </figure>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="how wrap" id="how">
        <SplitHeading text="Ask once. Watch it get done." />
        <ol className="steps">
          {STEPS.map((st, i) => (
            <li key={st.title} className="reveal" style={{ ['--d' as string]: `${i * 0.08}s` }}>
              <span className="steps__n">{i + 1}</span>
              <h3>{st.title}</h3>
              <p>{st.body}</p>
            </li>
          ))}
        </ol>
        <figure className="shot shot--wide reveal">
          <Shot src="/assets/app-setup.webp" alt="Choosing the starter team: Wing is always on, suggested roles are ticked, and each card shows what it uses" width={1600} height={1000} sizes="(max-width: 1200px) 100vw, 1160px" />
          <figcaption>Pick who joins on day one. Wing suggests a starter team for your kind of work; you can hire more any time.</figcaption>
        </figure>
        <ul className="rooms reveal" aria-label="Departments">
          {ROOMS.map((r) => <li key={r.name} style={{ ['--c' as string]: r.color }}>{r.name}</li>)}
        </ul>
      </section>

      <Film />
      <Tour />

      {/* CUSTOMIZE */}
      <section className="customize wrap" id="customize">
        <SplitHeading text="Built around your kind of work." />
        <p className="lead reveal">Start from a ready use case or write your own. Name the rooms, describe the roles and give the manager house rules. The studio, hiring and routing all follow.</p>
        <div className="cases reveal" aria-label="Use cases">
          {CASES.map((c) => (
            <div key={c.name} className="case"><b>{c.name}</b><span>{c.team.join(' · ')}</span></div>
          ))}
        </div>
        <div className="customize__grid">
          <ul className="points">
            {CUSTOMIZE.map((c, i) => (
              <li key={c.title} className="reveal" style={{ ['--d' as string]: `${0.05 + i * 0.08}s` }}>
                <div><h3>{c.title}</h3><p>{c.body}</p></div>
              </li>
            ))}
          </ul>
          <figure className="shot reveal" data-speed="-0.03">
            <Shot src="/assets/app-customize.webp" alt="Customize studio: editing a role’s name, department, color, brief, routing words and access" width={1600} height={1000} sizes="(max-width: 900px) 100vw, 640px" />
          </figure>
        </div>
      </section>

      {/* PROOF */}
      <section className="proof wrap" id="proof">
        <FlightPath />
        <div className="proof__grid">
          <div>
            <SplitHeading text="For code: not just written. Proven." />
            <p className="lead reveal">Software requests can run through the ticket pipeline. Every delivery ships with an acceptance record: each requested behavior, the revision that satisfied it, and the evidence that shows it.</p>
            <ul className="points">
              {PRINCIPLES.map((p, i) => (
                <li key={p.title} className="reveal" style={{ ['--d' as string]: `${0.05 + i * 0.1}s` }}>
                  <span className="ico"><svg viewBox="0 0 24 24" aria-hidden="true">{icons[p.icon]}</svg></span>
                  <div><h3>{p.title}</h3><p>{p.body}</p></div>
                </li>
              ))}
            </ul>
          </div>
          <AcceptanceRecord />
        </div>
      </section>

      {/* FEATURES */}
      <section className="features wrap" id="features">
        <SplitHeading text="Everything a small studio needs." />
        <div className="bento">
          <article className="card card--wide reveal">
            <div className="card__text"><h3>Tasks and Pulse</h3><p>Every piece of work by where it stands, and what each teammate produced, changed and cost. Figures come from what your AI provider reported for each run.</p></div>
            <Shot src="/assets/app-tasks.webp" alt="Task board with Working on it, Waiting on you, Done and Stopped columns" width={1600} height={1000} sizes="(max-width: 900px) 100vw, 480px" />
          </article>
          <article className="card reveal" style={{ ['--d' as string]: '.08s' }}><h3>Needs you</h3><p>Questions, decisions, failed runs and finished work in one column, filtered by department. Pick a numbered choice, take the recommended one or write your own answer.</p></article>
          <article className="card reveal"><h3>A memory per teammate</h3><p>Short notes each member reads before every job: your brand color, the names of your products, how you like things done.</p></article>
          <article className="card card--wide reveal" style={{ ['--d' as string]: '.08s' }}>
            <div className="card__text"><h3>Hire in four steps</h3><p>Who, the job, their access, a face. Choose a ready role or describe a new one, and decide exactly what each person may touch.</p></div>
            <Shot src="/assets/app-hire.webp" alt="Hire wizard with departments on the left and role cards" width={1600} height={1000} sizes="(max-width: 900px) 100vw, 480px" />
          </article>
          <article className="card reveal"><h3>Permissions that hold</h3><p>Start from Viewer, Reviewer, Contributor, Maintainer or Admin. Specwing enforces them: tools are withheld, and files deleted without permission come back before commit.</p></article>
          <article className="card reveal" style={{ ['--d' as string]: '.08s' }}><h3>Skills &amp; MCP</h3><p>Install skills from the catalog, a Git URL or a folder. Switch on Playwright, Context7 or your own MCP servers, and give each teammate their own loadout.</p></article>
          <article className="card reveal" style={{ ['--d' as string]: '.16s' }}><h3>Your machine, your AI</h3><p>Everything runs on your computer with the AI plan you already have. Each teammate works on its own copy and branch; your folder is never touched.</p></article>
        </div>
        <div className="works reveal">
          <span className="works__label">Works with</span>
          <div className="marquee">
            <div className="marquee__track">
              {[0, 1].map((k) => (
                <div className="marquee__set" key={k} aria-hidden={k === 1}>
                  {PROVIDERS.map((p) => <span key={p}>{p}</span>)}
                  <span className="dim">Offline demo included</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* COMPARE */}
      <section className="compare wrap">
        <SplitHeading text="A chat does one thing. A studio runs the work." />
        <div className="table reveal">
          <table className="table--stack" style={{ ['--cols' as string]: 2 }}>
            <thead><tr><th scope="col"><span className="sr">Question</span></th><th scope="col">One AI chat</th><th scope="col" className="us">Specwing Studio</th></tr></thead>
            <tbody>
              {COMPARE.map((r) => (
                <tr key={r.q}><th scope="row">{r.q}</th><td data-label="One AI chat">{r.a}</td><td className="us" data-label="Specwing Studio">{r.b}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Faq />

      {/* CTA */}
      <section className="cta wrap" id="download">
        <div className="cta__box reveal">
          <div className="cta__mesh" aria-hidden="true" />
          <div className="cta__text">
            <h2 className="h2">Open your studio. Hire your first team.</h2>
            <p className="lead">Setup takes four steps: name the workspace, pick a folder, choose who joins and sign in to your AI. Demo mode runs offline if you just want to look around.</p>
            <div className="hero__ctas">
              <a href={DOWNLOADS.installer} className="btn btn--primary btn--lg magnetic"><WinLogo />Download installer</a>
              <a href={DOWNLOADS.portable} className="btn btn--ghost btn--lg">Portable .exe</a>
            </div>
            <p className="fine">Free during the beta · Windows 11 x64 · Git for Windows required · v{VERSION}{BUILD !== VERSION ? ` · installer v${BUILD}` : ''}</p>
          </div>
          <div className="cta__art"><Shot src="/assets/app-open.webp" alt="" width={1600} height={1000} sizes="(max-width: 900px) 100vw, 560px" /></div>
        </div>
      </section>
    </>
  );
}
