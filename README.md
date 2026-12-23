# Nirmal's Notes

A static Astro 7 blog for practical notes about software, hardware, Linux, and developer tools. The interface follows the dark Catppuccin Mocha terminal aesthetic of `zsh-web`, with local fonts, accessible shadcn primitives, full-text Pagefind search, and no runtime backend.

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
npm run check:external-links
npm run test:e2e
npm test
npm run test:lighthouse
```

`npm run dev` builds and copies a local Pagefind index before Astro starts, so search works in development as well as in production. After adding or substantially editing an article during a running development session, refresh the index with `npm run search:sync`.

CI also runs WebKit. To include it locally, install Playwright’s WebKit system dependencies and run `PLAYWRIGHT_ALL_BROWSERS=1 npm test`.

The production build is written to `dist/`. Pagefind runs after Astro and adds its static search index to `dist/pagefind/<version>/`. The version in the path keeps a browser that cached an older Pagefind from pairing it with a new index, so only content-hashed files there are cached for a year. The development copy under `public/pagefind/` is generated, ignored by Git, and removed automatically before every production build to prevent stale files from being deployed.

## Performance checks

Run `npm run build` before `npm run test:lighthouse`. The audit starts its own loopback server with gzip compression and immutable caching for hashed assets. It uses the standard Lighthouse mobile and desktop profiles with Playwright’s Chromium locally or the installed Chrome specified by `CHROME_PATH` in CI. CI runs the same command and uploads the HTML reports from `lighthouse-reports/`.

The seven routes cover Home, Blog, a code-heavy article, Tags, a thin tag archive, About and Search. CI requires a performance score of at least 95 to allow for timing variation and 100 in the other categories. If the first performance score falls below 95, the audit runs twice more and uses the median. Search and the WSL tag archive deliberately use `noindex`, so only the crawlability audit is omitted for those two pages. Local reports exclude CDN latency, Cloudflare response hints and any injected analytics.

Playwright separately delays page and search requests to check immediate feedback, repeated taps, Back, reduced motion and keyboard focus. The build checks limit home to four first-party scripts and verify that the generated Cloudflare Pages preload URLs match the build.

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
---
```

Optional fields are documented and validated in `src/content.config.ts`. Drafts are excluded from lists, feeds, search, and production routes.

## Medium import

The importer reads Nirmal's Medium RSS feed, converts supported HTML to Markdown, removes tracking parameters and pixels, and downloads article images locally.

```sh
npm run import:medium
```

Existing Medium IDs are skipped, making the normal command safe to run repeatedly. Use `--force` only when intentionally regenerating imported Markdown; it overwrites editorial cleanup in matching posts.

```sh
npm run import:medium -- --force
```

Review `scripts/medium-import-report.json` after each run, then check descriptions, heading hierarchy, code fences, image alt text, and outbound links before publishing.

## Structure

```text
src/
  components/       Layout, blog, SEO, and shadcn UI primitives
  content/blog/     Markdown articles with colocated images
  layouts/          Shared page and article layouts
  lib/              Content, dates, reading-time, and class helpers
  pages/            Static Astro routes, RSS, and robots.txt
  styles/           Catppuccin design tokens and prose styles
scripts/            Medium importer and its report
tests/e2e/          Playwright and axe accessibility tests
public/             Static icons, social image, and Pages headers
```
