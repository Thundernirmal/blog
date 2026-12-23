# Cross-site consistency audit: Blog

This report lists what is wrong on the blog at Medium severity, after an audit of the blog, the shell site and the portfolio together with a separate code review of each repository. The audit found nothing of High severity.

- **Date:** 23 and 24 December 2026
- **Audited commit:** `6d60fcb` on `main`
- **Compared with:** the shell site (`1c16f0a`) and the portfolio (`5909b77`)

The report describes the site at that commit. The fixes follow it in the same pull request.

## Summary

IDs that start with `C` affect more than one site and are the same in all three reports.

| ID | Finding | Kind |
| --- | --- | --- |
| [C-01](#c-01-clicks-are-lost-while-a-transition-runs) | Clicks are lost while a transition runs | Bug |
| [C-02](#c-02-outside-links-follow-different-rules) | Outside links follow different rules | Inconsistency |
| [B-01](#b-01-tabbing-back-through-the-header-scrolls-the-article-away) | Tabbing back through the header scrolls the article away | Accessibility |
| [B-02](#b-02-the-home-page-jumps-on-phones-when-the-font-arrives) | The home page jumps on phones when the font arrives | Performance |
| [B-03](#b-03-the-search-fields-focus-ring-is-too-faint) | The search field's focus ring is too faint | Accessibility |
| [B-04](#b-04-the-primary-button-loses-contrast-on-hover) | The primary button loses contrast on hover | Accessibility |
| [B-05](#b-05-hovering-a-link-downloads-the-page-twice) | Hovering a link downloads the page twice | Performance |
| [B-06](#b-06-the-live-site-still-serves-the-old-social-card) | The live site still serves the old social card | Bug, live |
| [B-07](#b-07-the-medium-importer-joins-the-lines-of-a-code-block) | The Medium importer joins the lines of a code block | Bug, latent |
| [B-08](#b-08-local-browser-tests-can-test-the-wrong-site) | Local browser tests can test the wrong site | Tests |

There is also one decision to make, [C-03](#c-03-one-apostrophe-for-the-site-names-decision), which may need no change here.

Start with C-01: it affects every visitor, on every page change. B-06 needs a cache purge in Cloudflare as well as a code change.

## How the audit was done

Fifteen separate reviews covered shared UI, styles, content, tooling, each codebase, and browser behaviour on desktop and mobile. The browser work used Chromium 161, Firefox 162 and WebKit 27.2 against local builds, plus checks on production. Duplicates were merged. Each finding here was then reproduced a second time, or its cause was read again in the code.

State of the repository at `6d60fcb`:

| Check | Result |
| --- | --- |
| `npm run build` | 27 pages, no errors |
| `npm run check` | 0 errors |
| `npm run test:scripts` | 7 passed |
| Browser suite | 674 passed, 61 skipped |
| Fixture suite | 16 passed |
| `npm audit` | 0 vulnerabilities |

The suite is green, so none of the findings below is caught by a test today.

To reproduce them locally:

```sh
npm ci
npm run build
PORT=4512 node scripts/serve-dist.mjs
```

## Findings on more than one site

### C-01: Clicks are lost while a transition runs

- **Severity:** Medium
- **Sites:** blog and portfolio are wrong; the shell site handles it

**Evidence.** While a view transition runs, its snapshot covers the page and the browser sends every click to `<html>`. The handler at `src/lib/theme.ts:145-150` looks for a toggle under the click target, finds none and does nothing. There are two cases:

| Case | Blog | Shell |
| --- | --- | --- |
| Theme toggle pressed again after 100 or 200ms | Second press lost, 3 of 3 each | Counted, 3 of 3 each |
| Another header link clicked 50 or 120ms after a page change | Click lost, 4 of 4 each | None lost |

The dead time is about 0.25s after each page change, and about 0.5s when an article opens or closes. Production behaves the same: 3 of 3 clicks lost at 100ms. Taps on a phone profile are lost too.

The test at `tests/e2e/site.spec.ts:364-372` works around this. Its comment says "Clicks are ignored while the previous navigation's view transition is still running".

**Impact.** A quick second choice does nothing and gives no sign that it was missed. `AGENTS.md` lists rapid taps among the things to protect.

**Reproduce.**

1. Open `/` with motion allowed.
2. Click "Blog" in the header. As soon as the new page shows, click "Tags".
3. The page stays on `/blog/`.
4. Separately, double-click the theme button. The theme changes once instead of returning to where it began.

**Fix.**

1. Port the forwarding from the shell site's `src/lib/theme.ts:127-146`. On `pointerdown` it skips the running transition, and it then sends the click to the element under the pointer.
2. Include the page transition, which the shell site stores in its `astro:before-swap` listener. Porting only the theme part would leave the more common case broken.
3. Replace the workaround in `site.spec.ts` with a test that clicks quickly at real mouse coordinates. `element.click()` bypasses the overlay and would pass either way.

### C-02: Outside links follow different rules

- **Severity:** Medium
- **Sites:** blog and shell are wrong; the portfolio follows one rule (new tab, arrow, hidden note)

**Evidence.** The same destination opens differently depending on which link is used:

| Destination | Link | Opens in |
| --- | --- | --- |
| Blog source on GitHub | Header, `src/components/layout/Header.astro:75` | New tab |
| Blog source on GitHub | Footer "Source", `src/components/layout/Footer.astro:21` | Same tab |
| Medium | Home and About, `src/pages/index.astro:167`, `src/pages/about.astro:51` | New tab |
| Medium | Footer, `src/components/layout/Footer.astro:22` | Same tab |

**Impact.** Readers can't predict whether a link will take them away from the page.

**Reproduce.** On a desktop width, click the GitHub link in the header, then "Source" in the footer.

**Fix.** Agree one rule for the three sites first and write it into the shared section of each `AGENTS.md`, which must stay identical. Then align the two footer links. If the rule is "new tab", add the arrow and the hidden "(opens in a new tab)" text with it: `tests/e2e/review-u5.spec.ts:383-397` requires all three together.

### C-03: One apostrophe for the site names (decision)

The blog calls itself "Nirmal’s Notes" with a curly apostrophe (`src/config.ts:2`, since `6d60fcb`). The shell site is still "Nirmal's Shell" with a straight one, and the portfolio writes the blog's name with a straight one. The names are the largest text on both home pages, so the difference shows.

If the curly mark is chosen, nothing changes here and the sister sites follow. If the straight mark is chosen, the blog's name, titles, feed and social card all change. In that case, make the change before the card is redrawn for B-06.

## Findings on the blog only

### B-01: Tabbing back through the header scrolls the article away

- **Severity:** Medium

**Evidence.** In `/blog/guide-to-computer-storage/` at scroll position 1500, moving back through the header controls with Shift+Tab gives these positions: 1500, 1092, 684, 276, 0. The shell site and the portfolio stay at 1500.

The cause is `scroll-padding-top` on the page (`src/styles/global.css:276`). It puts the sticky header outside the area the browser considers visible, so each focused header control makes the page scroll.

**Impact.** Keyboard readers lose their place in an article each time they move into the header.

**Reproduce.** Scroll halfway down an article, put focus on the theme button, then press Shift+Tab four times.

**Fix.** Add the rule the shell site already uses (`src/styles/global.css:105-109` there):

```css
.site-header :is(a, button) {
  scroll-margin-top: calc(-1 * (var(--site-header-height, 5rem) + 1rem));
}
```

Add a test that the scroll position doesn't change while focus moves through the header.

### B-02: The home page jumps on phones when the font arrives

- **Severity:** Medium
- **Threshold:** a layout shift below 0.1 counts as good

**Evidence.** `--font-display` (`src/styles/global.css:198`) falls straight back to Helvetica and Arial, with no fallback matched to Instrument Sans. Until the web font arrives, the title takes two lines instead of one. Both sister sites define an "Instrument Sans Fallback" face.

With the font files held back, `/` shifts by 0.148 to 0.205 at 320, 360, 390, 412 and 430px. Copying either sister site's fallback rules unchanged doesn't fix that at most widths:

| Width | Shell's rules (condensed face at 96%) | Portfolio's rules (95.9%) |
| --- | --- | --- |
| 320 | 0.152 | 0.149 |
| 360 | 0.174 | 0 |
| 390 | 0.001 | 0.001 |
| 412 | 0.200 | 0.200 |
| 430 | 0.210 | 0.210 |

With the shell site's rules and the condensed face at 93%, the shift was between 0 and 0.007 at all five widths.

**Impact.** On a slow connection the first screen moves visibly on every phone width tested.

**Reproduce.** Open `/` at 412px wide, delay every `.woff2` response by 1.5 seconds (for example with Playwright's `page.route`), and add up the `layout-shift` entries.

**Fix.**

1. First make the title's line height final. `.display` (`global.css:442`) is declared after `.page-title` (`global.css:378`) and overrides its line height and letter spacing by accident; moving it above restores them.
2. Copy the two "Instrument Sans Fallback" faces from the shell site's `src/styles/tokens.css:17-32`, but use `size-adjust: 93%` for the condensed one. The shell site needs the same change.
3. Put `"Instrument Sans Fallback"` after the web font in `--font-display`.
4. Add a delayed-font test at several phone widths.

These figures come from Liberation Sans, which has Arial's widths. Android's Roboto was not tested.

### B-03: The search field's focus ring is too faint

- **Severity:** Medium

**Evidence.** `src/styles/global.css:1316` sets `--pf-outline-focus` to 55% of the ring colour. Against the Latte page that is 2.58:1, below the 3:1 minimum for interface parts. The full `--ring`, used by every other control, is 6.24:1. The field's unfocused border is 3.46:1, so its edge gets fainter when it takes focus.

**Impact.** The main control on the search page has the weakest focus mark on the site.

**Reproduce.** Open `/search/` in the light theme and focus the field. Compare it with the focus ring on the theme button.

**Fix.** `--pf-outline-focus: var(--ring);`

### B-04: The primary button loses contrast on hover

- **Severity:** Medium

**Evidence.** The default variant in `src/components/ui/button.tsx:9` uses `hover:bg-primary/80`, which makes the fill see-through. In Latte the label drops from 6.24:1 to 4.25:1, below the 4.5:1 minimum for text of this size (14px, weight 500). The sister sites get stronger on hover: 6.24 to 6.79:1 on the shell site, 5.41 to 5.99:1 on the portfolio.

**Impact.** "Browse the notes" on the home page and "Home" on the 404 are hardest to read when pointed at. The button fades here and gets stronger on the other two sites.

**Reproduce.** Open `/` in the light theme and hover "Browse the notes".

**Fix.** Use the shell site's hover colour:

```text
hover:bg-[color-mix(in_oklab,var(--primary),var(--foreground)_18%)]
```

### B-05: Hovering a link downloads the page twice

- **Severity:** Medium

**Evidence.** `astro.config.mjs:104` prefetches every link on hover. `public/_headers` has no cache rule for pages, so Cloudflare sends `max-age=0, must-revalidate` and the click has to fetch the page again. Measured on production, hovering a link for 1.3 seconds and then clicking:

| Site | Bytes on hover | Bytes on click | Time for the click |
| --- | --- | --- | --- |
| Blog, Chromium | 5,151 | 4,896 | 232 to 366ms |
| Blog, Firefox | Same pattern | Same pattern | 202 to 330ms |
| Shell, Chromium | Prefetched | 0 | 3ms |

The shell site sends `public, max-age=60, stale-while-revalidate=600` for its pages.

**Impact.** The prefetch costs readers data and saves them no time.

**Reproduce.** On the live site, open the network panel, hover "About" for a second, then click it. Two requests for `/about/` appear, both with a body.

**Fix.**

1. First fix `scripts/preload-assets.mjs:21-24`. It always appends a new `/` rule with the `Link` header, and Cloudflare Pages keeps only the last rule for a path, so a separate `/` rule with `Cache-Control` would be lost. The shell site's copy of this script inserts `Link` into the existing rule.
2. Add the shell site's page rule to `public/_headers` for `/`, `/blog/*`, `/tags/*`, `/about/*` and `/search/*`.
3. Check the built `dist/_headers` for exactly one `/` rule that has both headers.

### B-06: The live site still serves the old social card

- **Severity:** Medium
- **Needs:** access to Cloudflare as well as a code change

**Evidence.** Commit `6d60fcb` redrew `public/og-default.png`. On 24 December, `https://blog.nirmalkatariya.com/og-default.png` still returned the previous file:

| | Live URL | Build |
| --- | --- | --- |
| Size | 37,463 bytes | 51,015 bytes |
| Cache | `HIT`, age 126,242s (35 hours) | |

Adding a query string to the live URL returned the new file, so the deployment is right and the cached copy is stale. `public/_headers:21-22` caches every `.png` for 604,800 seconds (a week) under a name that never changes, and a deploy doesn't clear it. This was seen from one Cloudflare location.

**Impact.** Links shared now can show the old card for up to a week. The same will happen after every change to an unhashed picture.

**Reproduce.** `curl -sI https://blog.nirmalkatariya.com/og-default.png`, then compare the length with `public/og-default.png`. The result will change once the cached copy expires.

**Fix.**

1. Now: purge that URL in Cloudflare.
2. In code: give the card a new address when it changes (a hashed file or a `?v=` value in `src/components/seo/SEO.astro`), or cut the cache time to a day, as the sister sites do. `SEO.astro:26-30` compares the path with `/og-default.png` to set the size and type, so update those lines too.

### B-07: The Medium importer joins the lines of a code block

- **Severity:** Medium (latent; the four published articles are not affected)

**Evidence.** `combineAdjacentCodeBlocks` in `scripts/import-medium.mjs:121-134` rebuilds each `<pre>` from `textContent`, which drops `<br>`. Medium separates code lines with `<br>`: 36 of 43 code blocks in one public Medium feed contain one. An import of a stubbed feed gave:

| Source | Imported |
| --- | --- |
| `<pre>cd /tmp<br>ls -la<br>make</pre>` | `cd /tmpls -lamake` |

There was no warning. The published articles are safe because their feed has one `<pre>` for each line, which the script joins correctly.

**Impact.** The next imported story with an ordinary code block would publish broken commands without notice.

**Reproduce.** Add the block above to `tests/scripts/medium-feed.xml`, run the script tests, and look at the imported code.

**Fix.** Replace each `br` inside a `pre` with a newline before reading `textContent`, for both the first block and the ones merged into it. Keep the new block in the test feed.

### B-08: Local browser tests can test the wrong site

- **Severity:** Medium

**Evidence.** `playwright.config.ts:4,28` uses port 4321 and sets `reuseExistingServer` outside CI. 4321 is Astro's default port, so it is also the port of `npm run dev` here and of the dev servers of both sister sites. With an unrelated server on the configured port, Playwright started nothing and tested that server's page instead.

**Impact.** With any dev server open, a local run tests that server and not `dist/`, which is what the README says it tests. A pass or a failure then means nothing. CI is not affected.

**Reproduce.** Run `npm run dev`, then `npm run test:e2e` in a second terminal. The suite uses the dev server.

**Fix.** Use a port of its own and `reuseExistingServer: false`, as the shell site does.

## Order of work

1. Decide C-02 and C-03. Both affect all three sites.
2. C-01 on its own, with its tests.
3. The title's line height before the fallback font (both in B-02).
4. `preload-assets.mjs` before the page cache rule (both in B-05).
5. B-06: purge now. Redraw the card, if it changes at all, after C-03.

B-01, B-03, B-04, B-07 and B-08 are independent and small.

## Left out

- Low-severity findings, such as the old theme showing after Back in Firefox when it was changed in a second tab.
- Rare conditions, including everything that appears only with text at 200%.
- One finding that appears only in the operating system's dark forced-colours mode: the matched word in search results is black on black.

## Not checked

- Safari on a Mac or iPhone. WebKit results come from Playwright's build.
- Real phones and screen readers.
- The Cloudflare dashboard.
- Most fixes in place. Only the font values in B-02 were tried.
