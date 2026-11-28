import type { Metadata } from 'next';
import LegalDoc, { type LegalSection } from '@/components/LegalDoc';
import { LEGAL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'How Specwing and this website handle your information.',
  alternates: { canonical: '/privacy' },
  openGraph: { url: '/privacy', title: 'Specwing Privacy Policy' }
};

const sections: LegalSection[] = [
  { id: 'summary', title: 'Summary', body: <ul><li>The Specwing app runs on your computer and keeps its data there.</li><li>Your code reaches only the coding assistants and services you connect, under their own policies.</li><li>This website sets no cookies and runs no advertising or analytics trackers.</li></ul> },
  { id: 'app', title: 'The desktop app', body: <><p>Specwing stores its database, logs, task worktrees and settings on your computer, under <code>%APPDATA%\Specwing\data</code>. Uninstalling the app and deleting that folder removes them.</p><p>The app does not send your repositories, tickets, prompts or acceptance records to us. Pilot metrics are exported to a file on your computer and leave it only if you choose to share that file.</p></> },
  { id: 'providers', title: 'Coding assistants you connect', body: <p>When you connect Claude Code, Codex, Google Antigravity CLI, GitHub, MCP servers or similar tools, Specwing passes them the ticket and the parts of your repository they need to do the work. Those providers process that data under their own privacy policies and terms. Please review them before connecting.</p> },
  { id: 'website', title: 'This website', body: <><p>The website is hosted on Vercel. Like most hosts, Vercel processes technical request data such as IP address, browser type and the pages requested, in order to deliver and protect the site. We do not use cookies, advertising or analytics trackers on this site.</p><p>Downloads are served by GitHub Releases, which processes request data under GitHub&rsquo;s privacy statement.</p></> },
  { id: 'contact-data', title: 'When you contact us', body: <p>If you email us or open an issue on GitHub, we receive what you send, such as your name, email address or GitHub username and your message. We use it only to respond and to improve Specwing, and keep it only as long as needed for that.</p> },
  { id: 'rights', title: 'Your rights', body: <p>Depending on where you live, you may have the right to access, correct, delete or export personal data we hold about you, and to object to or restrict its use. Email {LEGAL.email} and we will respond within the time the law requires.</p> },
  { id: 'children', title: 'Children', body: <p>Specwing is a tool for software professionals and is not directed to children under 16.</p> },
  { id: 'changes', title: 'Changes to this policy', body: <p>If we change how we handle information, for example by adding opt-in usage analytics or accounts for paid plans, we will update this page and the effective date before the change applies.</p> },
  { id: 'contact', title: 'Contact', body: <p>{LEGAL.entity}, {LEGAL.address}. Email: {LEGAL.email}.</p> }
];

export default function PrivacyPage() {
  return (
    <LegalDoc
      title="Privacy Policy"
      intro={<p className="lead">Specwing is built to keep your code on your machine. This page explains what that means in practice.</p>}
      sections={sections}
    />
  );
}
