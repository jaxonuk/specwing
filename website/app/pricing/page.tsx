import type { Metadata } from 'next';
import PricingTable from '@/components/PricingTable';
import Faq from '@/components/Faq';
import SplitHeading from '@/components/SplitHeading';
import JsonLd from '@/components/JsonLd';
import { PLANS, PRICING_FAQ } from '@/lib/content';
import { DOWNLOADS, SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'Specwing is free while in beta. Compare the Free, Pro and Max plans planned for version 1.0.',
  alternates: { canonical: '/pricing' },
  openGraph: { url: '/pricing', title: 'Specwing pricing — free during the beta' }
};

const ROWS: Array<[string, string, string, string]> = [
  ['Ticket-to-PR pipeline', 'Yes', 'Yes', 'Yes'],
  ['Acceptance records', 'Yes', 'Yes', 'Yes'],
  ['Agents', 'Up to 3', 'Unlimited', 'Unlimited'],
  ['Connected repositories', '1', 'Unlimited', 'Unlimited'],
  ['Delivery', 'Patch, Local staging', '+ Pull requests', '+ Pull requests'],
  ['Studio and direct jobs', '—', 'Yes', 'Yes'],
  ['Skills & MCP loadouts', '—', 'Yes', 'Yes'],
  ['Usage dashboard', '—', 'Yes', 'Yes'],
  ['Parallel tasks across repositories', '—', '—', 'Yes'],
  ['Shared playbook rules', '—', '—', 'Yes'],
  ['Support', 'GitHub community', 'Priority triage', 'Direct channel']
];

const ld = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Specwing',
  applicationCategory: 'DeveloperApplication',
  operatingSystem: 'Windows 11',
  url: `${SITE_URL}/pricing`,
  downloadUrl: DOWNLOADS.installer,
  offers: PLANS.map((p) => ({ '@type': 'Offer', name: p.name, price: '0', priceCurrency: 'USD', description: `${p.name} plan, free during the beta` }))
};

export default function PricingPage() {
  return (
    <>
      <JsonLd data={ld} />
      <section className="page-hero wrap">
        <p className="beta-pill load"><span className="dot" />Public beta · every plan is free right now</p>
        <h1 className="page-title load" style={{ ['--d' as string]: '.12s' }}>Pay nothing while we build it with you.</h1>
        <p className="lead load center" style={{ ['--d' as string]: '.24s' }}>
          Specwing is in beta, so every feature in every plan is unlocked at no cost. Paid plans begin with version 1.0, and you will hear about it here first.
        </p>
      </section>

      <section className="wrap pricing">
        <PricingTable />
        <p className="fine center reveal">Prices in USD, excluding tax. Model usage is billed by your own provider, not by Specwing.</p>
      </section>

      <section className="wrap compare-plans">
        <SplitHeading text="Compare plans" />
        <div className="table reveal">
          <table className="table--stack" style={{ ['--cols' as string]: 3 }}>
            <thead><tr><th scope="col"><span className="sr">Feature</span></th><th scope="col">Free</th><th scope="col" className="us">Pro</th><th scope="col">Max</th></tr></thead>
            <tbody>
              {ROWS.map(([f, a, b, c]) => (
                <tr key={f}><th scope="row">{f}</th><td data-label="Free">{a}</td><td className="us" data-label="Pro">{b}</td><td data-label="Max">{c}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Faq items={PRICING_FAQ} title="Pricing questions" id="pricing-faq" />
    </>
  );
}
