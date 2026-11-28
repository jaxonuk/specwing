import { LEGAL } from '@/lib/site';

export type LegalSection = { id: string; title: string; body: React.ReactNode };

export default function LegalDoc({ title, intro, sections }: { title: string; intro: React.ReactNode; sections: LegalSection[] }) {
  return (
    <>
      <section className="page-hero wrap legal-hero">
        <h1 className="page-title load">{title}</h1>
        <p className="fine load" style={{ ['--d' as string]: '.1s' }}>Effective {LEGAL.effective}</p>
      </section>
      <div className="wrap legal">
        <nav className="legal__toc" aria-label="On this page">
          <p>On this page</p>
          <ol>{sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>)}</ol>
        </nav>
        <article className="legal__body">
          <div className="legal__intro">{intro}</div>
          {sections.map((s, i) => (
            <section key={s.id} id={s.id}>
              <h2><span>{i + 1}.</span> {s.title}</h2>
              {s.body}
            </section>
          ))}
        </article>
      </div>
    </>
  );
}
