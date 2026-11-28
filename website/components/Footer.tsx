import Link from 'next/link';
import { DOWNLOADS, REPO, SITE, VERSION } from '@/lib/site';

export default function Footer() {
  return (
    <footer className="footer wrap">
      <div className="footer__row">
        <div className="footer__brand">
          <img src="/assets/lockup.svg" alt="Specwing" width={160} height={26} />
          <p className="fine">{SITE.tagline}</p>
          <p className="footer__badge"><span className="dot" />v{VERSION} beta · free while in beta</p>
        </div>
        <div className="footer__cols">
          <div><b>Product</b><Link href="/#tour">How it works</Link><Link href="/#film">Film</Link><Link href="/#studio">Studio</Link><Link href="/pricing">Pricing</Link><Link href="/changelog">Changelog</Link></div>
          <div><b>Download</b><a href={DOWNLOADS.installer}>Windows installer</a><a href={DOWNLOADS.portable}>Portable .exe</a><a href={DOWNLOADS.releases}>All releases</a></div>
          <div><b>Resources</b><a href={REPO}>GitHub</a><a href={`${REPO}/issues`}>Report an issue</a><Link href="/#faq">FAQ</Link></div>
          <div><b>Legal</b><Link href="/terms">Terms of Service</Link><Link href="/privacy">Privacy Policy</Link></div>
        </div>
      </div>
      <p className="footer__copy">© 2026 Specwing. All rights reserved.</p>
    </footer>
  );
}
