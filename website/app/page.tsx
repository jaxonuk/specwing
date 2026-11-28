import Image from 'next/image';
import Link from 'next/link';
import Wing from '@/components/Wing';
import TicketCard from '@/components/TicketCard';
import FlightPath from '@/components/FlightPath';
import Film from '@/components/Film';
import Tour from '@/components/Tour';
import AcceptanceRecord from '@/components/AcceptanceRecord';
import Faq from '@/components/Faq';
import SplitHeading from '@/components/SplitHeading';
import JsonLd from '@/components/JsonLd';
import { COMPARE, FAQ, PRINCIPLES, PROVIDERS, QUICK_ACTIONS, ROOMS } from '@/lib/content';
import { DOWNLOADS, SITE, SITE_URL, VERSION } from '@/lib/site';

export const metadata = {
  title: { absolute: 'Specwing — From ticket to tested pull request' },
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
    name: 'Specwing',
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Windows 11',
    softwareVersion: VERSION,
    description: SITE.description,
    url: SITE_URL,
    downloadUrl: DOWNLOADS.installer,
    image: `${SITE_URL}/assets/og.jpg`,
    screenshot: `${SITE_URL}/assets/studio.webp`,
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
            <Link className="pill load" style={{ ['--d' as string]: '.1s' }} href="/#studio">
              <span className="pill__tag">New</span>Studio: watch your agent team work in a pixel office
            </Link>
            <h1 className="hero__title">
              <span className="line"><span>From ticket</span></span>
              <span className="line"><span>to tested</span></span>
              <span className="line"><span className="shine">pull request.</span></span>
            </h1>
            <p className="lead load" style={{ ['--d' as string]: '.55s' }}>
              Hand Specwing a ticket. Its agents agree on what done means, build in an isolated worktree, run your real checks, fix what breaks, and return a change that comes with proof.
            </p>
            <div className="hero__ctas load" style={{ ['--d' as string]: '.7s' }}>
              <a href={DOWNLOADS.installer} className="btn btn--primary btn--lg magnetic"><WinLogo />Download free for Windows</a>
              <a href="#film" className="btn btn--ghost btn--lg" data-play>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z" /></svg>
                Watch the film
              </a>
            </div>
            <p className="fine load" style={{ ['--d' as string]: '.85s' }}>Free during the beta · Windows 11 x64 · Works with Claude Code, Codex and Google Antigravity CLI</p>
          </div>
          <Wing><TicketCard /></Wing>
        </div>
        <FlightPath />
      </section>

      <Film />
      <Tour />

      {/* PROOF */}
      <section className="proof wrap" id="proof">
        <div className="proof__grid">
          <div>
            <SplitHeading text="Not just coded. Proven." />
            <p className="lead reveal">Every delivery ships with an acceptance record: each requested behavior, the revision that satisfied it, and the evidence that shows it.</p>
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

      {/* STUDIO */}
      <section className="studio wrap" id="studio">
        <SplitHeading text="Your agent team, in one office." />
        <p className="lead reveal">Studio gives every agent a desk in its role&rsquo;s room. They walk to work when a task starts, wait in the Lounge when they are free, and raise a question mark the moment a task needs you. Double-click anyone to open their terminal.</p>
        <ul className="rooms reveal" aria-label="Rooms">
          {ROOMS.map((r) => <li key={r.name} style={{ ['--c' as string]: r.color }}>{r.name}</li>)}
        </ul>
        <div className="studio__grid">
          <figure className="shot reveal" data-speed="-0.04">
            <Image src="/assets/studio.webp" alt="Studio: a pixel office with Planning, Build, QA lab, Review, Shipping and Lounge rooms, a developer at work and a live work panel" width={1440} height={900} sizes="(max-width: 900px) 100vw, 590px" />
            <figcaption>Ctrl+click to pick a crew and give each agent its own job. Every writable job gets its own worktree and branch.</figcaption>
          </figure>
          <figure className="shot reveal" data-speed="0.04" style={{ ['--d' as string]: '.12s' }}>
            <Image src="/assets/hire.webp" alt="Hire an agent dialog with a pixel avatar, pipeline role, connection and permission checkboxes" width={1440} height={900} sizes="(max-width: 900px) 100vw, 590px" />
            <figcaption>Hire as many agents as you need and decide exactly what each may touch: files, commands, the web or MCP tools.</figcaption>
          </figure>
        </div>
      </section>

      {/* FEATURES */}
      <section className="features wrap" id="features">
        <SplitHeading text="Built for the whole job, not just the diff." />
        <div className="bento">
          <article className="card card--wide reveal">
            <div className="card__text"><h3>Dashboard</h3><p>Tokens per day, cache reads, spend and runs, broken down by agent, provider, model and repository. Every figure comes from what Claude Code and Codex reported.</p></div>
            <Image src="/assets/dashboard.webp" alt="Dashboard with tokens used, cache reads, spend, runs, a tokens-per-day chart and tokens by agent" width={1440} height={1000} sizes="(max-width: 900px) 100vw, 480px" />
          </article>
          <article className="card reveal" style={{ ['--d' as string]: '.08s' }}><h3>Skills &amp; MCP</h3><p>Install skills from the catalog, a Git URL or a local folder. Switch on Playwright, Chrome DevTools, Context7 or your own MCP servers, and give each agent its own loadout.</p></article>
          <article className="card reveal">
            <h3>Quick actions</h3>
            <p>Press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>A</kbd> and start common work with the prompt, skills and MCP servers already in place.</p>
            <div className="chips">{QUICK_ACTIONS.map((q) => <span key={q}>{q}</span>)}</div>
          </article>
          <article className="card card--wide reveal" style={{ ['--d' as string]: '.08s' }}>
            <div className="card__text"><h3>Repositories and terminals</h3><p>Every task, job and worktree for a repository in one place. Export a patch, discard finished work, open a terminal. Your folder and your own branches are never deleted.</p></div>
            <Image src="/assets/repo.webp" alt="Repository view listing tasks, jobs and worktrees with patch export and terminal" width={1440} height={900} sizes="(max-width: 900px) 100vw, 480px" />
          </article>
          <article className="card reveal"><h3>Permissions that hold</h3><p>Start from Viewer, Reviewer, Contributor, Maintainer or Admin. Specwing enforces them: tools are withheld, and files deleted without permission come back before commit.</p></article>
          <article className="card reveal" style={{ ['--d' as string]: '.08s' }}><h3>Direct agent jobs</h3><p>Outside the pipeline, hand chosen agents independent jobs. Writers commit to their own branch; reviewers inspect and report back.</p></article>
          <article className="card reveal" style={{ ['--d' as string]: '.16s' }}><h3>Project terminal</h3><p>One terminal per repository that remembers where you cd&rsquo;d, with every task and job streaming live in tabs beside it.</p></article>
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
        <SplitHeading text="An agent writes code. Specwing ships it." />
        <div className="table reveal">
          <table>
            <thead><tr><th scope="col"><span className="sr">Question</span></th><th scope="col">A coding agent on its own</th><th scope="col" className="us">With Specwing</th></tr></thead>
            <tbody>
              {COMPARE.map((r) => (
                <tr key={r.q}><th scope="row">{r.q}</th><td>{r.a}</td><td className="us">{r.b}</td></tr>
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
            <h2 className="h2">Assign the ticket. Get back a tested change.</h2>
            <p className="lead">Start with the sample ticket. It runs offline, fails a browser check on the first revision and passes after the repair, all in about a minute.</p>
            <div className="hero__ctas">
              <a href={DOWNLOADS.installer} className="btn btn--primary btn--lg magnetic"><WinLogo />Download installer</a>
              <a href={DOWNLOADS.portable} className="btn btn--ghost btn--lg">Portable .exe</a>
            </div>
            <p className="fine">Free during the beta · Windows 11 x64 · Git for Windows required · v{VERSION} · <a href={DOWNLOADS.releases}>Release notes and checksums</a></p>
          </div>
          <div className="cta__art"><Image src="/assets/wing.webp" alt="" width={1600} height={900} sizes="(max-width: 900px) 100vw, 560px" /></div>
        </div>
      </section>
    </>
  );
}
