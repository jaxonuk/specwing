import type { Metadata } from 'next';
import { CHANGELOG } from '@/lib/content';
import { DOWNLOADS, REPO } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Changelog',
  description: 'What is new in each Specwing release.',
  alternates: { canonical: '/changelog' },
  openGraph: { url: '/changelog', title: 'Specwing changelog' }
};

export default function ChangelogPage() {
  return (
    <>
      <section className="page-hero wrap wrap--narrow left">
        <h1 className="page-title load">Changelog</h1>
        <p className="lead load" style={{ ['--d' as string]: '.12s' }}>Every release, newest first. Builds and checksums live in the <a href={DOWNLOADS.releases}>release folder on GitHub</a>.</p>
      </section>
      <section className="wrap wrap--narrow timeline">
        {CHANGELOG.map((r) => (
          <article key={r.version} className="release reveal" id={`v${r.version}`}>
            <div className="release__meta">
              <time dateTime={r.date}>{new Date(r.date + 'T00:00:00Z').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })}</time>
              <a className="release__tag" href={`${REPO}/tree/main/release/${r.version}`}>v{r.version}</a>
            </div>
            <div className="release__body">
              <h2>{r.title}</h2>
              <ul>{r.items.map((i) => <li key={i}>{i}</li>)}</ul>
            </div>
          </article>
        ))}
      </section>
    </>
  );
}
