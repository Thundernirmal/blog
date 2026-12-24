# Nirmal’s Notes

A static Astro 7 blog for practical notes about software, hardware, Linux, and developer tools. The interface shares the terminal look of `zsh-web`, in Catppuccin Latte and Mocha: it follows the system setting until the reader picks one. It has local fonts, accessible shadcn primitives, full-text Pagefind search, and no runtime backend.

The approved product and technical decisions live in [SPEC.md](./SPEC.md).

## Requirements

- Node.js 24.24.0 or newer
- npm 10.9 or newer

Two packages stay behind their latest release: `typescript` on 6.x, because `@astrojs/check` does not accept 7 yet, and `@types/node` on the major version of the pinned Node. The `svgo` overrides in `package.json` replace two parsers with known vulnerabilities; remove them once `svgo` depends on `css-select` 7 and `css-what` 8.1 itself.

## Local development

```sh
npm install
npx playwright install chromium firefox
npm run dev
# In another terminal, stop a background Astro dev server with:
# npm run dev:stop
```

Astro serves the site at `http://localhost:4321`. Useful checks:

```sh
npm run check
npm run build
npm run test:scripts
npm run test:e2e
npm test
npm run test:lighthouse
```

`npm run dev` builds and copies a local Pagefind index before Astro starts, so search works in development as well as in production. After adding or substantially editing an article during a running development session, refresh the index with `npm run search:sync`.

CI also runs WebKit. To include it locally, install Playwright’s WebKit system dependencies and run `PLAYWRIGHT_ALL_BROWSERS=1 npm test`.

`npm test` runs the type check, the script tests, the build and Playwright, in that order. `npm run test:e2e` tests whatever is in `dist/`, so build first. The tests start a server of their own on port 4415 (`PORT` changes it) and stop if something already uses it, so they never test a development server by mistake.

`npm run test:fixture` builds a temporary copy of the site with generated posts and tests what the real articles cannot show, such as many pages and a draft. The copy takes about 700 MB in the temporary folder, which `TMPDIR` can change, and is deleted afterwards. CI runs it as its own job.

The production build is written to `dist/`. Pagefind runs after Astro and adds its static search index to `dist/pagefind/<version>/`. The version in the path keeps a browser that cached an older Pagefind from pairing it with a new index, so only content-hashed files there are cached for a year. The development copy under `public/pagefind/` is generated, ignored by Git, and removed automatically before every production build to prevent stale files from being deployed.

## Performance checks

Run `npm run build` before `npm run test:lighthouse`. The audit starts its own loopback server with gzip compression and immutable caching for hashed assets. It uses the standard Lighthouse mobile and desktop profiles with Playwright’s Chromium locally or the installed Chrome specified by `CHROME_PATH` in CI. CI runs the same command and uploads the HTML reports from `lighthouse-reports/`.

The seven routes cover Home, Blog, a code-heavy article, Tags, a thin tag archive, About and Search. CI requires a performance score of at least 95 to allow for timing variation and 100 in the other categories. If the first performance score falls below 95, the audit runs twice more and uses the median. Search and the WSL tag archive deliberately use `noindex`, so only the crawlability audit is omitted for those two pages. Local reports exclude CDN latency, Cloudflare response hints and any injected analytics.

Playwright separately delays page and search requests to check immediate feedback, repeated taps, Back, reduced motion and keyboard focus. The build checks limit home to four first-party scripts and verify that the generated Cloudflare Pages preload URLs match the build.

## Link and live site checks

```sh
npm run build
npm run check:external-links
npm run check:live
```

`check:external-links` tries every external link in `dist/` and fails when one is dead. Some sites refuse automated visits (401, 403 or 429); those are listed to check by hand and do not fail it. Two links in the imported articles are known to be dead and stay as they were published, so the script lists them as known. The full report is `link-report/external-links.json`, which Git ignores.

`check:live` only reads the published site: the main pages answer 200, an unknown address answers 404, and a search for the newest article finds it. Run it after a deployment. To check another address, such as a preview, add it: `npm run check:live -- https://<preview>.pages.dev`.

Both run every Monday in `.github/workflows/links.yml`, and by hand from the Actions tab. GitHub switches off scheduled workflows in a public repository after 60 days without activity; the Actions tab has the button to switch them on again.

## Writing an article

Create `src/content/blog/<slug>/index.md`. Keep article images beside the Markdown file so Astro can optimize them at build time.

```yaml
---
title: "Article title"
description: "A concise search and social description."
slug: "article-slug"
publishedAt: "2026-08-09T00:00:00.000Z"
updatedAt: "2026-08-09T00:00:00.000Z"
draft: false
tags: ["astro", "web-development"]
tone: "teal"
heroImage: "./image-01.jpeg"
heroAlt: "What the photograph shows."
---
```

`tone` is the note's colour: `mauve`, `pink`, `red`, `peach`, `yellow`, `green`, `teal` or `blue`. Pick it from the photograph, and not the one the note before or after it has. Without it the note is mauve. `heroImage` is optional, but needs `heroAlt`. Remove `updatedAt` until the article changes.

The folder's name is the article's address, unless `slug` gives another. Slugs and tags use lowercase letters, digits and single hyphens. The build stops, and names the file, for any other form, for an empty or impossible date, for two articles with one address, and for a heading without a letter or digit. It only warns about a date in the future and about neighbours that share a tone.

The other optional fields are documented and validated in `src/content.config.ts`. Drafts are excluded from lists, feeds, search, and production routes. The development server shows them.

## Medium import

The importer reads Nirmal's Medium RSS feed, converts supported HTML to Markdown, removes tracking parameters and pixels, and downloads article images locally.

```sh
npm run import:medium
```

Existing Medium IDs are skipped, making the normal command safe to run repeatedly. It only adds new stories. The `--force` option rewrites the articles already here from the feed and throws away their descriptions, picture descriptions, colours and corrected headings, so do not use it on the published ones.

Review `scripts/medium-import-report.json` after each run, then check descriptions, heading hierarchy, code fences, image alt text, and outbound links before publishing.

## Deployment

Cloudflare Pages is connected to the GitHub repository. Merging to `main` publishes the site, and every pull request gets a preview deployment.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Install | `npm ci` (managed by Pages) |
| Build command | `npm run build` |
| Build output | `dist` |
| Node | 24.24.0, from `.node-version` |
| Adapter | None; static output |

Response headers come from `public/_headers`; the build adds the home page's preload hints to its rule in the copy in `dist/`. Cloudflare Web Analytics is on in the Cloudflare dashboard. Cloudflare adds its script while delivering a page, so it is not in `dist/`.

After a deployment, run `npm run check:live`. If something is wrong, roll back to the previous deployment in the Cloudflare dashboard, then revert the commit.

## Social card and icons

`npm run draw:images` draws `public/og-default.png` and the home-screen icon `public/favicon.png` from the SVG files beside them, in Playwright's Chromium with the site's own fonts. Run it after changing either SVG. The address of the card in each page's metadata carries a hash of the picture, so caches fetch a changed card at once.

## Structure

```text
src/
  components/       Layout, blog, SEO, and shadcn UI primitives
  content/blog/     Markdown articles with colocated images
  config.ts         Name, address, author and links of the site
  content.config.ts Fields an article may have
  layouts/          Shared page and article layouts
  lib/              Content, dates, reading time, theme, motion and navigation helpers
  pages/            Static Astro routes, RSS, and robots.txt
  styles/           Catppuccin design tokens and prose styles
scripts/
  build-search-index.mjs, clean-pagefind-for-build.mjs, preload-assets.mjs
                    Build steps: search index and preload headers
  sync-pagefind-for-dev.mjs
                    Search index for the development server
  serve-dist.mjs    Local server for the built site, used by the tests
  lighthouse.mjs    Lighthouse budgets
  check-external-links.mjs, check-live-site.mjs
                    Weekly checks
  draw-images.mjs   Social card and home-screen icon
  build-fixture.mjs Copy of the site with generated posts, and its tests
  import-medium.mjs, medium-import-report.json
                    Medium importer and its last report
tests/e2e/          Playwright and axe accessibility tests
tests/fixture/      Tests of the site built with generated posts
tests/scripts/      Node tests for the scripts, without a browser
.github/workflows/  CI for every pull request, and the weekly checks
public/             Static icons, social image, and Pages headers
```
