# Specwing website

Static landing page for Specwing. Plain HTML, CSS and JavaScript — no build step, no dependencies.

```
website/
├─ index.html      page markup
├─ styles.css      brand tokens, layout, animations
├─ main.js         hero streamline field, scroll reveals, film player, product tour, acceptance record
├─ vercel.json     caching headers
├─ assets/         screenshots (webp), logo SVGs, og.jpg
└─ video/          specwing-ad.mp4 (48 s, 1080p60, piano) + poster.jpg
```

## Preview locally

```powershell
cd website
npx serve .          # or: python -m http.server 8080
```

Opening `index.html` directly also works.

## Deploy to Vercel

Dashboard: **Add New → Project →** import the repo → set **Root Directory** to `website` → Framework preset **Other** → Deploy. No build command or output directory is needed.

CLI:

```powershell
npm i -g vercel
cd website
vercel          # preview
vercel --prod   # production
```

## Before launch

- Download links: set `DOWNLOADS.installer` and `DOWNLOADS.portable` at the top of `main.js`.
- Social preview: once the domain is known, make `og:image` in `index.html` an absolute URL (`https://your-domain/assets/og.jpg`).
- The acceptance record in the "Not just coded. Proven." section is illustrative; AC-3 and AC-4 wording and the evidence labels are examples.
- Replacing the film: drop a new `video/specwing-ad.mp4` (H.264 + AAC, `-movflags +faststart`) and `video/poster.jpg`.

All motion is switched off for visitors who ask for reduced motion.
