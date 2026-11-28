import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="page-hero wrap notfound">
      <p className="notfound__code load">404</p>
      <h1 className="page-title load" style={{ ['--d' as string]: '.1s' }}>This page flew off course.</h1>
      <p className="lead load center" style={{ ['--d' as string]: '.2s' }}>The link may be old or mistyped. Head back and pick up the route from the start.</p>
      <div className="hero__ctas center load" style={{ ['--d' as string]: '.3s' }}>
        <Link href="/" className="btn btn--primary btn--lg">Back to home</Link>
        <Link href="/pricing" className="btn btn--ghost btn--lg">See pricing</Link>
      </div>
    </section>
  );
}
