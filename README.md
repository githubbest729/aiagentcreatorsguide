# 2026 AI Agent Practical Creator's Guide (PWA)

A zero-dependency, offline-first Progressive Web App containing **360 numbered, implementation-focused rules** for building production-grade AI agents, across 10 domains (hallucination prevention, multi-agent architecture, MCP security, backend resilience, memory & retrieval, frontend agent UX, runtime governance, evaluation, observability, and rollout).

Live URL after deployment: <https://githubbest729.github.io/aiagentcreatorsguide/>

## Features
- Instant search (ID, title, instruction, verification) + filters: domain, priority, layer, status (All / Completed / Remaining / Bookmarked)
- Production-readiness tracker with overall and per-domain progress (saved in `localStorage`)
- Bookmarks, one-click **Copy Rule** (Markdown), export/import progress (`.json`), Markdown audit report export
- Detail drawer with `Esc` / arrow-key navigation and deep links such as `#rule-042`
- Install button (`beforeinstallprompt`) + iOS "Add to Home Screen" helper, update toast ("New version available — Reload"), online/offline pill, Light / Dark / System theme
- Print stylesheet, high-contrast and reduced-motion support

## Deploy to GitHub Pages (step by step)

1. Create a **new, empty repository** named exactly `aiagentcreatorsguide` under the `githubbest729` account (leave "Add a README" unchecked).
2. Unzip `aiagentcreatorsguide-pwa.zip`. The files must sit at the **repository root** (`index.html` at the top level, not inside a sub-folder).
3. Upload everything, **including hidden files** (`.nojekyll`, `.well-known/`):
   - Web: on the empty repo page choose **uploading an existing file**, drag the *contents* of the unzipped folder in, then **Commit changes**. If your browser's drag-and-drop skips dot-folders, use the git method below.
   - Git:
     ```bash
     cd <the-unzipped-folder>   # the one containing index.html
     git init -b main
     git add -A
     git commit -m "Initial PWA release"
     git remote add origin https://github.com/githubbest729/aiagentcreatorsguide.git
     git push -u origin main
     ```
4. In the repo go to **Settings → Pages**. Under **Build and deployment** pick **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**.
5. Wait ~1 minute, then open <https://githubbest729.github.io/aiagentcreatorsguide/>. Open it once online so the service worker can precache everything; after that it works offline.
6. Verify: Chrome DevTools → **Application** → *Manifest* (no errors, icons and screenshots resolve) and *Service Workers* (activated). Run Lighthouse → PWA.

## Shipping an update
Edit files, then bump `VERSION` at the top of `sw.js` (for example `v1.0.1`) and push. Returning users see the **"New version available — Reload"** toast.

## Paths and hosting notes
- `manifest.webmanifest` uses `id: "/aiagentcreatorsguide/"`, `scope: "/aiagentcreatorsguide/"` and `start_url: "/aiagentcreatorsguide/index.html"`, as required for this subdirectory URL. Assets use relative `./` paths. To host under a different path, update those three manifest fields and the four shortcut URLs.
- `.nojekyll` stops Jekyll from filtering dot-folders.
- **Trusted Web Activity (Google Play):** `.well-known/assetlinks.json` is a valid template. Replace `package_name` and the SHA-256 fingerprint with your signed app's values (the fingerprint shown is Google's public documentation sample). Digital Asset Links are verified at the **origin root** (`https://githubbest729.github.io/.well-known/assetlinks.json`), which GitHub serves only from a repository named `githubbest729.github.io`; place a copy of the file there when you are ready to publish to Play.

## Editing the rules
All rules live in `js/guide-data.js` (`GUIDE_DATA`, 360 objects with `id, category, title, instruction, priority, layer, verification`). If you add or remove rules, update `GUIDE_CATEGORIES` counts in the same file and bump the service-worker `VERSION`.

## File map
```
index.html · manifest.webmanifest · sw.js · offline.html · robots.txt · sitemap.xml · .nojekyll
css/styles.css · js/guide-data.js · js/app.js
icons/ (16–512 px, maskable 192/512) · images/og-image.png · screenshots/ · .well-known/assetlinks.json
favicon.ico · favicon.svg · apple-touch-icon.png
```
