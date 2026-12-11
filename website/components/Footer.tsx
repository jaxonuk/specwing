import Link from 'next/link';
import { DOWNLOADS, SITE, VERSION } from '@/lib/site';

export default function Footer() {
  return (
    <footer className="footer wrap">
      <div className="footer__row">
        <div className="footer__brand">
          <img className="only-light" src="/assets/lockup-ink.svg" alt="Specwing" width={160} height={26} />
          <img className="only-dark" src="/assets/lockup-light.svg" alt="Specwing" width={160} height={26} />
          <p className="fine">{SITE.tagline}</p>
          <p className="footer__badge"><span className="dot" />v{VERSION} beta · free while in beta</p>
          <a className="footer__partner" href="https://www.nvidia.com/en-us/startups/" target="_blank" rel="noopener noreferrer">
            <img src="/assets/nvidia-inception.png" alt="NVIDIA Inception Program member" width={116} height={44} />
            <span>Member of the NVIDIA Inception program</span>
          </a>
        </div>
        <div className="footer__cols">
          <div><b>Product</b><Link href="/#how">How it works</Link><Link href="/#tour">Product tour</Link><Link href="/#customize">Customize</Link><Link href="/#film">Film</Link><Link href="/pricing">Pricing</Link><Link href="/changelog">Changelog</Link></div>
          <div><b>Download</b><a href={DOWNLOADS.installer}>Windows installer</a><a href={DOWNLOADS.portable}>Portable .exe</a></div>
          <div><b>Resources</b><Link href="/#faq">FAQ</Link></div>
          <div><b>Legal</b><Link href="/terms">Terms of Service</Link><Link href="/privacy">Privacy Policy</Link></div>
        </div>
      </div>
      <p className="footer__copy">© 2026 Specwing. All rights reserved. NVIDIA and the NVIDIA logo are trademarks of NVIDIA Corporation.</p>
    </footer>
  );
}
