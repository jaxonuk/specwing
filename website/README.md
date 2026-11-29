# Specwing website (Next.js)

Marketing site for Specwing. Next.js App Router + TypeScript, no UI libraries. All motion is CSS, SVG and one canvas.

Pages: `/` (home), `/pricing`, `/changelog`, `/terms`, `/privacy`, plus a custom 404.
SEO: per-page metadata and canonical URLs, Open Graph and Twitter cards, JSON-LD (Organization, SoftwareApplication, FAQPage, VideoObject), `/robots.txt`, `/sitemap.xml` and `/manifest.webmanifest` generated from `app/robots.ts`, `app/sitemap.ts` and `app/manifest.ts`.

```
website/
├─ app/
│  ├─ layout.tsx        metadata, Inter via next/font, fixed <Backdrop/>
│  ├─ page.tsx          page sections
│  └─ globals.css       brand tokens, backdrop, every animation
├─ components/
│  ├─ Backdrop.tsx      aurora gradient blobs, panning grid, streamline canvas, grain
│  ├─ Wing.tsx          logo: outline draws in, vanes light in turn, follows the pointer
│  ├─ FlightPath.tsx    ticket → criteria → worktree → checks (fail → repair → pass) → PR
│  ├─ Film.tsx          48 s product film; frame tilts flat as it scrolls in
│  ├─ Tour.tsx          auto-advancing product tabs with progress bars
│  ├─ AcceptanceRecord.tsx  criteria verify one by one when visible
│  ├─ Faq.tsx, Nav.tsx, Effects.tsx (scroll reveal, magnetic buttons, card spotlight, parallax)
├─ lib/site.ts          site URL, version, download links, legal details
├─ lib/content.ts       all copy: tour, FAQ, plans and prices, changelog
└─ public/assets, public/video
```

## Run

This folder is its own project (it has its own `pnpm-workspace.yaml`, so it stays separate from the Electron app at the repo root).

```powershell
cd website
pnpm install        # or: npm install
pnpm dev            # http://localhost:3000
pnpm build && pnpm start
```

Node 20.9 or newer.

## Deploy to Vercel

Dashboard: **Add New → Project** → import the repo → **Root Directory: `website`** → Framework preset is detected as **Next.js** → Deploy.

CLI:

```powershell
npm i -g vercel
cd website
vercel            # preview
vercel --prod     # production
```

The production domain is `https://specwing.co` (set in `lib/site.ts`). `NEXT_PUBLIC_SITE_URL` can override it, e.g. for a preview deployment.

## Before launch

- **Site URL:** production builds use `https://specwing.co`. Add `specwing.co` (and `www.specwing.co` redirecting to it) under Vercel → Settings → Domains. Set `NEXT_PUBLIC_SITE_URL` only to override it. Sitemap, robots and canonical URLs use it.
- **Legal details:** replace the bracketed values in `LEGAL` in `lib/site.ts` (entity, email, address, jurisdiction). Have the Terms and Privacy pages reviewed by a lawyer; they are a starting draft.
- **Prices:** Pro and Max prices and plan limits are in `PLANS` in `lib/content.ts`. They are shown as "after 1.0" prices; everything is $0 during the beta.
- **Releases:** add each new version to `CHANGELOG` in `lib/content.ts` and bump `VERSION` in `lib/site.ts`; download links follow it.
- **Search Console:** after deploying, submit `https://your-domain/sitemap.xml` in Google Search Console and Bing Webmaster Tools.
- The acceptance record in "Not just coded. Proven." is illustrative; AC-3 and AC-4 wording and the evidence labels are examples.
- New film: replace `public/video/specwing-ad.mp4` (H.264 + AAC, `-movflags +faststart`) and `public/video/poster.jpg`.

Visitors who ask for reduced motion get a still page: no aurora drift, streamlines, grain or auto-advancing tabs.
