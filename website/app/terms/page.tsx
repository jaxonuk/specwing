import type { Metadata } from 'next';
import Link from 'next/link';
import LegalDoc, { type LegalSection } from '@/components/LegalDoc';
import { LEGAL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'The terms that apply when you download or use Specwing.',
  alternates: { canonical: '/terms' },
  openGraph: { url: '/terms', title: 'Specwing Terms of Service' }
};

const sections: LegalSection[] = [
  { id: 'agreement', title: 'Agreement', body: <p>These terms are an agreement between you and {LEGAL.entity} (&ldquo;Specwing&rdquo;, &ldquo;we&rdquo;). By downloading, installing or using the Specwing desktop application or this website, you accept them. If you use Specwing for an organization, you accept them on its behalf and confirm you may do so.</p> },
  { id: 'beta', title: 'Beta software', body: <><p>Specwing is currently a public beta. Features may change, break or be removed, and builds may not be code-signed. Keep backups and review every change before you merge or deploy it.</p><p>During the beta every feature is available free of charge. We will announce paid plans on the <Link href="/pricing">pricing page</Link> before they take effect.</p></> },
  { id: 'license', title: 'Your licence to use Specwing', body: <p>We grant you a personal, non-exclusive, non-transferable, revocable licence to install and use Specwing on computers you own or control, for your own or your organization&rsquo;s software work. You may not resell, sublicense, or redistribute the application, remove notices, or reverse engineer it except where the law expressly allows.</p> },
  { id: 'your-code', title: 'Your code and content', body: <><p>Your repositories, tickets, prompts, outputs and acceptance records remain yours. Specwing runs on your computer and stores its data there. We do not claim ownership of anything you create with it.</p><p>You are responsible for having the rights to the code and data you give Specwing and its agents, and for reviewing what they produce before you use it.</p></> },
  { id: 'third-party', title: 'Coding assistants and other third-party services', body: <p>Specwing drives tools you connect yourself, such as Claude Code, Codex, Google Antigravity CLI, Git, GitHub and MCP servers. Your use of those tools is governed by their own terms and pricing, and anything you send through them is processed by their providers. We are not responsible for third-party services.</p> },
  { id: 'acceptable-use', title: 'Acceptable use', body: <><p>Do not use Specwing to:</p><ul><li>break the law or infringe anyone&rsquo;s rights;</li><li>build or deploy malware, or attack systems you are not authorized to test;</li><li>violate the usage policies of the providers you connect;</li><li>interfere with the website or the people who use it.</li></ul></> },
  { id: 'output', title: 'Generated output', body: <p>Agents can make mistakes. Acceptance records describe what the checks you configured observed; they are not a guarantee that software is correct, secure or fit for a purpose. You decide what to merge, ship and deploy.</p> },
  { id: 'paid', title: 'Paid plans', body: <p>When paid plans launch, the price, billing period and what each plan includes will be shown before you buy. Additional terms for payments, renewals and refunds will apply to paid plans and will be published at that time.</p> },
  { id: 'warranty', title: 'No warranty', body: <p>Specwing is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;, without warranties of any kind, express or implied, including merchantability, fitness for a particular purpose and non-infringement, to the fullest extent the law allows.</p> },
  { id: 'liability', title: 'Limitation of liability', body: <p>To the fullest extent the law allows, we are not liable for indirect, incidental, special, consequential or punitive damages, or for lost profits, data, or goodwill. Our total liability for any claim relating to Specwing is limited to the amount you paid us for it in the 12 months before the claim, or USD 50 if you paid nothing.</p> },
  { id: 'termination', title: 'Ending these terms', body: <p>You can stop using Specwing at any time by uninstalling it. We may suspend or end your licence if you breach these terms. Sections that by their nature should survive, such as ownership, disclaimers and limits of liability, continue after termination.</p> },
  { id: 'changes', title: 'Changes to these terms', body: <p>We may update these terms. We will change the effective date above and, for material changes, give notice on this website or in the app before they apply. Continuing to use Specwing after that means you accept the updated terms.</p> },
  { id: 'law', title: 'Governing law', body: <p>These terms are governed by the laws of {LEGAL.jurisdiction}, without regard to conflict-of-laws rules. Courts located there have jurisdiction, unless the law where you live gives you the right to bring a claim locally.</p> },
  { id: 'contact', title: 'Contact', body: <p>{LEGAL.entity}, {LEGAL.address}. Email: {LEGAL.email}.</p> }
];

export default function TermsPage() {
  return (
    <LegalDoc
      title="Terms of Service"
      intro={<p className="lead">The short version: Specwing runs on your machine, your code stays yours, it is free during the beta, and you review what agents produce before you ship it.</p>}
      sections={sections}
    />
  );
}
