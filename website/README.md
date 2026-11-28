# Specwing website (Next.js)

Marketing site for Specwing. Next.js App Router + TypeScript, no UI libraries. All motion is CSS, SVG and one canvas.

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
├─ lib/content.ts       all copy, tour data, download links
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

Set `NEXT_PUBLIC_SITE_URL` (for example `https://specwing.dev`) in the Vercel project so social previews use absolute image URLs.

## Before launch

- Download links: `DOWNLOADS` in `lib/content.ts`.
- The acceptance record in "Not just coded. Proven." is illustrative; AC-3 and AC-4 wording and the evidence labels are examples.
- New film: replace `public/video/specwing-ad.mp4` (H.264 + AAC, `-movflags +faststart`) and `public/video/poster.jpg`.

Visitors who ask for reduced motion get a still page: no aurora drift, streamlines, grain or auto-advancing tabs.
