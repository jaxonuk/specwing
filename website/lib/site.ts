// Site-wide settings. Fill in the bracketed values before launch.

const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || (vercelProd ? `https://${vercelProd}` : 'http://localhost:3000')
).replace(/\/$/, '');

export const SITE = {
  name: 'Specwing',
  tagline: 'From ticket to tested pull request.',
  description:
    'Specwing is a Windows desktop app that turns a ticket into a tested change. Agents write acceptance criteria, work in an isolated Git worktree, run your real checks, repair what fails and hand back proof.',
  keywords: [
    'AI coding agents', 'Claude Code', 'Codex', 'acceptance criteria', 'automated pull requests',
    'browser testing', 'Git worktree', 'AI developer tools', 'agent orchestration', 'Windows desktop app'
  ]
};

export const VERSION = '0.1.0';
export const REPO = 'https://github.com/jaxonuk/specwing';
// Builds are committed to release/<version>/ on main and served through GitHub's raw links.
const R = `${REPO}/raw/refs/heads/main/release/${VERSION}`;
export const DOWNLOADS = {
  installer: `${R}/Specwing-${VERSION}-win-x64-setup.exe`,
  portable: `${R}/Specwing-${VERSION}-win-x64-portable.exe`,
  releases: `${REPO}/tree/main/release/${VERSION}`,
  installerSha: 'd9543287d7d5c0d3105593dd9ad1a46184347482ef2149a3070ce75666295326',
  portableSha: 'a671894beda3de462222f073906550a18aaff8bfcf7b026b82ca55934f7465e0'
};

// Used on the Terms and Privacy pages. Replace before launch.
export const LEGAL = {
  entity: '[Legal entity name]',
  email: '[contact email]',
  address: '[Registered address]',
  jurisdiction: '[Country / state]',
  effective: '28 November 2026'
};
