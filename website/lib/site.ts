// Site-wide settings. Fill in the bracketed values before launch.

export const DOMAIN = 'specwing.co';
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.NODE_ENV === 'production' ? `https://${DOMAIN}` : 'http://localhost:3000')
).replace(/\/$/, '');

export const SITE = {
  name: 'Specwing',
  tagline: 'Your AI team, in one studio.',
  description:
    'Specwing Studio is a desktop app that gives you an office of AI agents. Tell the manager what you need; it hands each piece to the right teammate and brings back only what needs your decision. Code changes come with proof.',
  keywords: [
    'AI agent team', 'multi-agent workspace', 'AI coding agents', 'Claude Code', 'Codex', 'acceptance criteria', 'automated pull requests',
    'browser testing', 'Git worktree', 'AI developer tools', 'agent orchestration', 'Windows desktop app'
  ]
};

export const VERSION: string = '0.3.0';
// The newest installer actually committed to release/<build>/ on main. Download links use this, not VERSION,
// so they never point at a folder that does not exist yet (that gave a 404). Raise it when release/<version>/ is pushed.
export const BUILD: string = '0.1.0';
const REPO = 'https://github.com/jaxonuk/specwing';
// Builds are committed to release/<build>/ on main and served through GitHub's raw links.
const R = `${REPO}/raw/refs/heads/main/release/${BUILD}`;
export const DOWNLOADS = {
  installer: `${R}/Specwing-${BUILD}-win-x64-setup.exe`,
  portable: `${R}/Specwing-${BUILD}-win-x64-portable.exe`,
  // Copy from release/<version>/release-manifest.json after "pnpm package".
  installerSha: '',
  portableSha: ''
};

// Used on the Terms and Privacy pages. Replace before launch.
export const LEGAL = {
  entity: '[Legal entity name]',
  email: '[contact email]',
  address: '[Registered address]',
  jurisdiction: '[Country / state]',
  effective: '28 November 2026'
};
