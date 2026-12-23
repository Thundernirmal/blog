# Plan: fix the production review findings

A review of <https://blog.nirmalkatariya.com/> on 2026-12-23, at commit `6a71886`, found 74 issues. This plan covers all of them. It is written so that most of the work can be done by subagents at the same time, and it stands on its own: the review's working notes were temporary.

IDs such as `DESK-1` name the finding. [Section 9](#9-coverage) maps every ID to a package or an owner decision.

**Status:** proposed. Nothing here is implemented yet.

## 1. Outcome

- The home shelf, search, keyboard focus and printing work for everyone who uses them.
- Nobody follows wrong or outdated advice without being told.
- A broken build or a bad post cannot reach production unnoticed.
- The design keeps its character. Lighthouse stays at 95+ for performance and 100 elsewhere.

## 2. Order of work

```text
F0 Foundation ──► PR 0 (main)
      │
      ├─ PR 1  UI                  U1  U2  U3  U4  U5      five agents, parallel
      ├─ PR 2  Model and tooling   M1  T1                  two agents, parallel
      └─ PR 3  Content             C1  C2  C3  C4  C5      five agents, parallel; merged last
```

After F0, all twelve packages can start at once. Each owns its files, so none waits for another. PR 1 and PR 2 can merge in either order. PR 3 merges last: its update notes show only once U4 is in, and its tags need M1's icons.

**Merging publishes the site**, because Cloudflare deploys `main`. Only the owner merges PR 0 to PR 3, or says so for each one. Approving PR 3 covers the wording, the credits and the removed tag addresses.

| Package | Issues | Size | Needs a browser |
|---|---|---|---|
| F0 Foundation | contracts the others use | S | no |
| U1 Home and shelf | DESK-1, 6, 8; APP-2, 11; A11Y-4, 5, 6, 7, 10; CON-12 | L | yes |
| U2 Search | DESK-2, 9; MOB-2, 3, 8, 9; CON-15; APP-1, 9; A11Y-6, 8 | L | yes |
| U3 Focus, contrast, print | A11Y-1, 2, 8; APP-3, 12; DESK-3; OPS-13 | M | yes |
| U4 Article page | MOB-1, 4, 5, 6, 9; CON-4; APP-6, 7; DESK-7, 9; A11Y-6, 7, 9; OPS-4 | L | yes |
| U5 Header and navigation | DESK-4, 5, 7; A11Y-3; APP-8, 10, 12 | M | yes |
| M1 Content model, lists, feeds | APP-4, 5, 11, 12; OPS-4, 5, 8, 9, 10; DESK-6; CON-19 | L | some |
| T1 Tooling, CI, docs | OPS-1, 2, 4, 5, 6, 7, 11, 12, 14; CON-4, 6 | M | to draw the card |
| C1 WSL article | CON-1, 3, 8, 10, 14, 16, 17, 18, 19; MOB-5 | M | no |
| C2 Storage article | CON-2, 3, 7, 16, 17, 18, 19; MOB-7 | M | no |
| C3 Crypto article | CON-3, 11, 16, 17, 19 | S | no |
| C4 Mobile article | CON-3, 5, 6, 9, 16, 17, 18, 19 | S | no |
| C5 About, 404, redirects | CON-12, 13, 19; MOB-9 | S | no |

If agents are limited, start U1, U2, C1 and C2. They hold the findings that send people to the wrong place or give them wrong advice.

## 3. Owner decisions

Work proceeds on the default. The four marked **blocking** wait for an answer, but hold up only the item named.

| # | Decision | Default |
|---|---|---|
| D1 **blocking** | Is Cloudflare Web Analytics meant to be on? `SPEC.md` sections 4 and 12.5 rule it out, and the site does not mention it. (OPS-3) | None. Either switch it off in Cloudflare, or record the decision in `SPEC.md` and add a line to About. |
| D2 **blocking** | Wording of article corrections and credits (C1 to C5) | Agents draft; the owner approves PR 3 before it merges. |
| D3 **blocking** | GitHub settings: required checks, Dependabot alerts, secret scanning (OPS-1, OPS-7) | The owner changes them, or authorises an agent by name. |
| D4 **blocking** | Do the four Medium originals set their canonical link to this site? Medium blocks automated checks. | The owner checks each story's settings. |
| D5 | Contact on About (CON-13) | An "Email" link to the address the portfolio already publishes, and "Spotted a mistake? Tell me." |
| D6 | How home explains the gap since the newest post (CON-12) | Say what is there and where it came from, with no promise of new posts. |
| D7 | Phone Home mark, a mauve ">" shared by all three sites (MOB-1) | Keep it here and add a byline to articles. Propose a clearer mark for all three sites separately. |
| D8 | Shelf books move as others open (A11Y-4) | Keep the shelf; add a short delay before a book opens. |
| D9 | Contents list scrolls away on phones (MOB-4) | Keep the closed one-line list in view under the header. |
| D10 | Section names such as "F\*\*king Metaverse" on home (CON-20) | Leave them. It is the author's voice, and a matter of taste. |
| D11 | Tags (CON-19) | Trim 17 to 8; see [C5](#c5-about-404-and-redirects). |
| D12 | Full articles in the RSS feed (OPS-8) | Keep summaries, as `SPEC.md` 12.4 says. |

## 4. Rules for every agent

Give each agent this section, its own package, and the F0 contracts.

1. **Start.** Read `AGENTS.md`. Work in your own worktree, on the branch named in your package, created from `main` after PR 0 has merged. Run `npm ci` there. Do not symlink `node_modules` from elsewhere: the Astro build fails with "No cached compile metadata found".
2. **Reproduce first.** Show that the problem exists before changing anything. If it does not reproduce, report that and stop work on that item.
3. **Stay in your files.** Edit only what your package lists. If you need a change elsewhere, put it in your report for the integrator.
4. **Test on your own port.** Playwright reuses whatever server already answers on its port, so two worktrees on the default port would test each other's build. Always run:
   `PORT=<yours> npx playwright test --workers=2 --output=test-results/<package>`
   Add `PLAYWRIGHT_ALL_BROWSERS=1` where WebKit matters, as for U2 and U4.
5. **Add tests to a new file**, `tests/e2e/review-<package>.spec.ts`. Change an existing test only if your package lists it, and never loosen one to make it pass. If another one breaks because of a change this plan asks for, report it. Take counts, titles and tags from `tests/e2e/posts.ts`.
6. **Check** `npm run check`, `npm run build`, your new tests and the existing tests for the area. Leave the full suite to the integrator.
7. **For anything visible**, look at screenshots at 390px and 1440px in both themes, and with reduced motion.
8. **Shared UI** follows the shared section of `AGENTS.md`: compare the same interaction on the Shell and Portfolio sites first, and list any matching change they need.
9. **Do not** push, open a PR, change repository or Cloudflare settings, or edit `AGENTS.md`. Commit to your branch with a short imperative subject.
10. **Report** in under 300 words: IDs done, IDs not done and why, tests added, before and after evidence, requests for other packages, and anything you could not verify.

**Machine limits.** Match the number of agents to the machine. Without `--workers`, Playwright takes half the cores for each agent. With 8 cores, run at most four browser-using agents at once; the content packages can run beside them. Ports: U1 4411, U2 4412, U3 4413, U4 4414, U5 4415, M1 4416 and 4417, T1 4418, C1 to C5 4421 to 4425.

### File ownership

| Files | Owner |
|---|---|
| `src/pages/index.astro`, `src/styles/home.css`, `src/lib/sections.ts`, new `src/lib/home.ts` | U1 |
| `src/pages/search.astro`, `src/styles/search.css`, `src/lib/search-layout.ts`, new `src/lib/search-query.ts`, new `src/pages/search-words.json.ts` | U2 |
| `src/styles/global.css`, from `#article-search {` to the end of `@layer components` | U2 |
| `src/styles/global.css`: from `/* --- Articles --- */` up to `/* Older/Newer`, all `.fold` rules, and the `.article-prose` image rules | U4 |
| `src/styles/global.css`, everything else; new `src/styles/print.css`; `src/components/ui/**` | U3 |
| `src/layouts/PostLayout.astro`, `TableOfContents.astro`, `ShareButton.astro`, `PostMeta.astro`, new article components, `ec.config.mjs` | U4 |
| `Header.astro`, `Footer.astro`, `BaseLayout.astro`, `TextLink.astro`, `src/lib/theme.ts`, `navigation-status.ts`, new `focus-return.ts` | U5 |
| `src/content.config.ts`, `src/lib/content.ts`, `src/lib/dates.ts`, `src/pages/blog/**`, `src/pages/tags/**`, `src/pages/rss.xml.ts`, `Pagination.astro`, `TagLink.astro`, `astro.config.mjs`, new `public/feed.css`, new fixture files | M1 |
| `scripts/**` except M1's fixture script, `.github/**`, `package.json`, `README.md`, `SPEC.md`, `public/*.png`, `public/*.svg` | T1 |
| One folder each under `src/content/blog/` | C1 to C4 |
| `src/pages/about.astro`, `src/pages/404.astro`, new `public/_redirects` | C5 |
| `AGENTS.md` | integrator |

## 5. F0: Foundation

One agent, before everything else. Branch `fix/review-f0-foundation`. The apostrophe is the only visible change.

1. **`updateNote`** in `src/content.config.ts`: optional string, 1 to 90 characters, so that it fits a phone. It is a short sentence on what has changed since the article was written. U4 shows it; C1 to C4 fill it in (CON-4).
2. **`countWords`** in `src/lib/reading-time.ts`: export the existing cleaned count. U1 uses it for spine heights.
3. **The site's name**: use a curly apostrophe, like every other title (DESK-9), in `SITE.name` and `SITE.homeTitle` in `src/config.ts`, and where it is typed out in `search.astro:23` and `blog/index.astro:16`. Remove the unused `shortName` (APP-12). Update the four tests that use the straight one: `site.spec.ts` lines 186, 658 and 1094, and `site-consistency.spec.ts` line 389.
4. **`package.json`**: add `"test:fixture": "node scripts/build-fixture.mjs"`. M1 writes the script.

**Done when** the full suite passes and nothing else has changed on the page.

The copy code in `ShareButton.astro` and `index.astro` stays separate (part of APP-12, declined). Sharing it gives the home page an import, which turns its inline script into a fifth file and breaks its tested limit of four.

## 6. Packages

"Tested" means the fix was tried during planning, either on the live page or in a scratch build. Everything else is a proposal, and the agent may choose better if the acceptance still holds.

### U1: Home and shelf

Branch `fix/review-u1-home`.

| Issue | Problem | Change | Accept when |
|---|---|---|---|
| DESK-1 **High** | Moving to the third book often opens the fourth, and a click goes there (4 of 8 tries). While books open and close their `flex-grow` values add up to less than 1, so the row slides under the pointer. | `flex-grow: 100` on the open book, `home.css:245`. Tested: 0 of 8 live, and 0 of 6 in Firefox and in Chromium. | A test moves the pointer from the open cover to each spine at several speeds, waits for the animation, clicks, and always lands on that book. A pointer resting in the 4px gap between books keeps the book it came from open; extend each book's hit area over the gap. |
| APP-2 | In Firefox the newest book starts closed and swings open on each visit. | Repeat the first book's open values (size, cover, spine) outside the container query. Tested in Firefox: open from the first frame. | Its width has one value from first paint. Check that the phone pile has not changed. |
| A11Y-4 | Overshoot a book, move back, and a different one is there. | Per D8, delay opening by about 120ms for the pointer only: `.shelf:hover li { transition-delay: 120ms }`, and the same for the cover, spine, photograph and plate. Do not hang it on `li:hover`: between two books nothing is hovered, and the delay drops to zero (tested). Reduced motion already clears delays. | Overshoot and return within the delay: nothing moves. The DESK-1 test still passes. |
| A11Y-5 | With WCAG text spacing the title runs off a phone (509px page at 390px), and spine titles are cut. | Drop `white-space: nowrap` from the h1. Let spine titles shrink or clamp by whole lines. | No sideways scroll at 320 and 390 with text-spacing overrides. The title stays on one line at normal spacing. |
| A11Y-7 | In high contrast the books lose their edges. | A 1px border on `.shelf-note` under `forced-colors: active`. | Seen in a forced-colors screenshot. |
| A11Y-10 | 55 Tab stops; note titles are not headings; "Read the latest" names nothing. | In "Inside the notes", replace the `dl` with a group per note: `h3` and `ul`. Add hidden text naming the article to the button when it opens one. | Heading outline is h1, h2, h3, so a screen reader can jump between notes. The look is unchanged. The number of Tab stops stays, as the section links are the point of the list. |
| CON-12 | "Read the latest" opens a 2022 opinion piece, and nothing explains the gap. | When the newest post is over a year old at build time, the button becomes "Browse the notes" and goes to `/blog/`. Add one line, built from the posts: "Notes from 2020 to 2022, first published on Medium." Never hard-code counts or years. | Both states are covered, by a pure function in `src/lib/home.ts`. Playwright cannot import `sections.ts`, which needs Astro. |
| DESK-6 | The feed strip sends people to raw XML with no explanation. | Say what to do with it, such as "Paste this address into your feed reader". It stays a strip. M1 styles the feed itself. | Fits at 320px. |
| DESK-8 | The preview looks clickable but is not, and changes as you move towards it. | Wait about 100ms before switching. Let a click on the panel follow its section's link; it stays hidden from assistive technology. | Moving from "Timeline" to its preview keeps that preview. |
| A11Y-6 | The feed Copy button does nothing without JavaScript. | Hide it with `html:not([data-theme])`, as the theme toggle is hidden. | JavaScript off: no dead button. |
| APP-11 | "All 1 articles"; "emph asis" in previews; pictures written without `./` are missed. | Singular forms. Strip inline tags without adding a space. Accept both paths. | Tests of the pure functions, moved to `src/lib/home.ts`. |

**Existing tests that may change:** `site.spec.ts` 655 (button), 675, 741, 771 and 808 (list markup, preview delay). Home must stay within four scripts, so keep its script free of imports: Astro then leaves it inline.

### U2: Search

Branch `fix/review-u2-search`.

**Cause of the bad results.** Pagefind needs every word to match, and falls back to shorter words when it does not know one. "docker" matches "do", "typescript" matches "types", "bitcon" matches "bit". Its scores do not separate good from bad ("iphone" scores 4.1, "bitcoin" 1.2), so filtering by score will not work.

**Approach.** Correct the query before searching:

1. `src/pages/search-words.json.ts` lists the words used in published titles, descriptions, tags and text. Fetch it when the search page is first used, never on other pages.
2. `src/lib/search-query.ts`, pure functions: split and normalise; drop question words ("how", "to", "on", "vs") unless nothing else is left; keep a typed word if it is the start of a word in the articles, or differs only by a simple ending (never the reverse: "docker" must not pass because "do" is a word); replace a near miss by the closest known word (one edit, a swap of two letters counting as one; two edits from eight letters); set aside the rest.
3. Wrap the instance's `triggerSearch`, so the field keeps what was typed and Pagefind gets the corrected words. `searchTerm` then holds the corrected words, so check `shownQuery` and the saved row heights in `search-layout.ts`.
4. Say what happened: "Showing results for ubuntu", or "Nothing mentions docker." If the word list fails to load, search as today.

| Query | Must give |
|---|---|
| `docker`, `kubernetes`, `typescript`, `prometheus` | no results, topics shown |
| `ubunto`, `wls`, `linx` | the WSL article |
| `bitcon`, `cryptocurency` | the crypto article |
| `how to install ubuntu on windows`, `install ubuntu on windows`, `dual boot` | the WSL article |
| `ssd vs hdd`, `nvme speed`, `drives` | the storage article first |
| `installing`, `installation` | the WSL article |
| `<script>`, `%`, emoji, one letter, 300 characters | no error, nothing run as HTML |

A prototype of these rules gave every result above in Chromium. If an article edit adds one of the "no results" words, choose another word for the test.

| Issue | Change | Accept when |
|---|---|---|
| DESK-2, MOB-2 | As above. | The table passes in Chromium, Firefox and WebKit. |
| MOB-3 | When the match is in the text, show Pagefind's excerpt with the match marked, and link to the matching section. Keep the description when the excerpt has no mark. Use the element's `resultTemplate` function, which gets the raw result: the text template cannot test for a mark, and `hide-sub-results` empties its sections. | "dual boot" shows those words and opens near them. |
| CON-15 | Keep "Or pick a topic" when there are no results (`#article-search:has(…) + .search-topics` in `global.css`). | "zzxxqq" shows the topics. The test at `site.spec.ts:1058` still passes. |
| APP-1 | Hide Pagefind's `.pf-error` boxes. On `error`, show one plain message with "Try again" that reloads the page with its query; browsers may cache a failed import, so a retry in place is unreliable. Clear it on `results`. | With `/pagefind/**` blocked there is one message; after it is unblocked, "Try again" gives results. |
| APP-9, A11Y-6 | Put fallback text inside `<pagefind-input>`, pointing to Blog and Tags. The element replaces it when it starts. | JavaScript off, and script blocked: a sentence and two links, with no layout jump on a normal load. |
| A11Y-8 | Raise the search field's border to 3:1 (`--pf-border`). | Computed contrast in both themes. |
| MOB-8 | On Enter with a coarse pointer, blur the field so the keyboard closes. In short landscape windows, hide the introduction line. | Emulated touch test; at 844x390 the first result starts higher than its present 316px. |
| MOB-9 | Set the "Clear" button in the site font. | Computed style. |
| DESK-9 | Wrap very long queries in the summary. | No overflow with 300 characters. |

**Existing tests to keep passing:** `site.spec.ts` 370 to 416, 854 to 928, 1058 and 1269, and all of `navigation.spec.ts`. No Pagefind or word-list request may happen before Search is opened.

### U3: Focus, contrast and print

Branch `fix/review-u3-styles`.

| Issue | Problem | Change | Accept when |
|---|---|---|---|
| A11Y-1 **High** | In high-contrast mode most links and buttons show no focus. The ring is a box-shadow, which forced colours remove. | One rule outside the layers: `@media (forced-colors: active) { :focus-visible { outline: 3px solid Highlight !important; outline-offset: 2px; } }`. Tested on the header and footer. | For every kind of control on Home, an article, Tags and Search, a forced-colors screenshot differs with focus. |
| A11Y-2 | Focus on the main button barely shows: same mauve, touching it. | Add a ring offset in the page colour for the `default` variant. | Visible in both themes in a screenshot. |
| A11Y-8 | Link underlines are 1.3 to 1.9:1. | Under `prefers-contrast: more`, raise `--input` and footer underlines to 3:1. The normal look stays, as it is shared with the sister sites. | Computed contrast with emulated `prefers-contrast`. |
| APP-3 | Code blocks still join `--` into one dash, because Expressive Code resets the rule at `global.css:321`. | Outside the layers: `.article-prose .expressive-code :is(pre, code, span) { font-variant-ligatures: none; }`. | Computed value is `none` on the spans, and `wsl --set-version` shows two dashes. |
| DESK-3 | Printing puts "Skip to main content" over the text, tags over links, and pale text on white. | New `print.css`; see below. | A PDF of all four articles and home, from both themes, reads cleanly. Look at every page. |
| APP-12 | Unused UI code. | Remove `ui/badge.tsx`, `ui/kbd.tsx`, and unused exports and tokens. Confirm each with a search first. | Check and build pass. |
| APP-12 | The Mocha palette is written twice. | Keep both, and add a test that the two blocks are equal. | The test fails if one is edited. |
| OPS-13 | "focus rings reach 3:1 contrast" never computes contrast. | Use the calculation from the shelf test at `site.spec.ts:699`. | A pale ring makes it fail. |

Starting point for `print.css`, tested on the WSL article in the dark theme:

```css
@media print {
  .skip-link, .site-header, .toc-disclosure, .toc-rail, .post-nav,
  [data-share-control], footer { display: none !important; }
  html, html[data-theme] {
    color-scheme: light;
    --background: #fff; --card: #fff; --foreground: #1c1c28;
    --muted-foreground: #4c4f69; --border: #bbb; --primary: #5b21b6;
  }
  body > div, main, article, .post-column, .post-column > div { display: block !important; }
  img, pre, .expressive-code { break-inside: avoid; }
  h2, h3 { break-after: avoid; }
}
```

Still to solve there: a tinted strip at the right edge of the cover, code colours in the dark theme, spacing lost by `display: block`, and lazy images that have not loaded.

**Existing tests that may change:** `site.spec.ts:1136`, `site-consistency.spec.ts:380`.

### U4: Article page

Branch `fix/review-u4-article`.

| Issue | Problem | Change | Accept when |
|---|---|---|---|
| MOB-1 | On phones an article names nobody until the footer. | A line "By Nirmal Katariya", linked to About, on the same line as the date but outside `[data-post-meta]`, which listings share. A line of its own breaks the 540px limit below. | Visible on the first phone screen. |
| CON-4 | "Some details may have changed. Read it on Medium" is vague, and leads to the same old text. | Show `updateNote` when set, else today's sentence. Move the link to the end of the article, beside the tags, as "First published on Medium". | Correct with and without the field. |
| DESK-7 | That link has the arrow but opens in the same tab. | Rule: the arrow means a new tab. Open it in one, with the hidden note `TextLink` uses. | Every link with the arrow opens a new tab. |
| MOB-9 | It is 18px high. | In its new place, give it a 44px target on touch screens. | Measured. |
| MOB-4 | The contents list is gone after the first of ten screens. | Per D9, keep the closed line stuck below the header on phones. The open list scrolls inside the screen. Add the line's height to `scroll-padding-top`, or headings land under it: set it on `html:has(.toc-disclosure)` in your region, which beats the rule in `base`. Show no section name until the first heading has passed. | Every contents link lands clear of both bars at 320, 390 and landscape. Focus is never hidden. |
| MOB-5 | Wrapped commands look like new lines. | `hangingIndent: 2` in `ec.config.mjs` `defaultProps`. Tested: applied in the build. | Seen at 320 and 390. |
| MOB-6 | Text in screenshots is tiny on phones, and tapping does nothing. | Where an image is shown well below its natural width, a script wraps it in a button that opens a `dialog` with the largest file. Without script it stays an image. | Works by touch, keyboard and Escape; focus returns to the image. |
| APP-7 | After a click the marker jumps back and runs through the sections. In a tall window it can end on the wrong one. | Hold the clicked section until `scrollend`, with a timer where that is missing, then until the reader scrolls. | The marker changes once per click, at 1280x800 and 1280x1400. |
| APP-6 | One long word in a heading cuts off the whole contents list. | `minmax(0, 1fr)` and `overflow-wrap: anywhere` on both lists. | The rail stays 272px with a 60-letter word. |
| A11Y-9 | The rail clips the focus ring on the right. | An inset ring, or 3px of inline padding. | All four sides visible. |
| A11Y-7 | In high contrast the marker shows every section but the current one. | `background: Highlight; forced-color-adjust: none` on the marker. | Forced-colors screenshot. |
| DESK-9 | Share copies the last section's `#anchor`. | Share the canonical address. | Test with a hash in the address. |
| A11Y-6 | Share does nothing without JavaScript. | Hide it with `html:not([data-theme])`. | JavaScript off. |

**Watch:** `site.spec.ts:957` needs the text to start within 540px at 320px wide. It starts at 509px today. The byline on the date line and a 90-character note bring it to 529px (measured in Chromium and WebKit), so there is little to spare. Test it on the mobile article, which has the longest header, with a note of full length: the real notes arrive only in PR 3.

Also add tests for the code copy button and for native sharing, which have none (OPS-4).

**Existing tests that may change:** `site.spec.ts` 510, 524, 552, 569, 598, 1168 and 1185.

### U5: Header and navigation

Branch `fix/review-u5-navigation`.

| Issue | Problem | Change | Accept when |
|---|---|---|---|
| DESK-4 | Ctrl+K, then typing at once, loses letters: "nvme speed" arrives as "eed". | From the shortcut until the field has focus, collect printable keys, then put them in the field and send one `input` event. Drop them on Escape or if the navigation is cancelled. Leave input methods and other shortcuts alone. Pagefind can replace the field as it loads, so do not bind to one element. | Typing at 0, 100 and 300ms after the shortcut gives the whole text, also with a slowed page. |
| DESK-5 | Clicking Search does not focus the field. | Pass `focusSearch` for fine-pointer and keyboard use. Touch stays as it is. | Mouse, Enter and touch each tested. |
| A11Y-3 | Back restores scroll but not focus: 21 Tabs to return to the same row. | `focus-return.ts`: when a link is followed by keyboard, remember it with that history entry. On going back, focus it with `preventScroll`. Do nothing for mouse and touch. | From the last row of `/blog/`, Enter then Back leaves focus on that row, and scroll is still exact. |
| APP-8 | If a browser downloads the feed, "Loading page…" stays. | `data-astro-reload` on links to `.xml`, in `TextLink` and `Footer`. The integrator adds it to the feed address in `index.astro`. | With an attachment header added, no pending state remains. |
| APP-10 | A theme change misses other open tabs. | Listen for `storage` on the theme key. | Two-page test. |
| APP-12 | The footer year is fixed at build time. | Correct it in the browser when the year is later. | Test with a mocked clock. |
| DESK-7 | The arrow is not used consistently. | Check that `TextLink`, header and footer follow the rule in U4. No visible change expected. | Reported. |

**Existing test that must change:** `navigation.spec.ts:189` clicks Search after a cancelled shortcut and expects no focus, which DESK-5 reverses. Make that later visit one that should not focus the field, such as a touch, and keep the check that a cancelled shortcut leaves nothing behind.

**Existing tests to keep passing:** the rest of `navigation.spec.ts`, and `site-consistency.spec.ts` 256 and 380 to 660. Home must stay within four scripts.

### M1: Content model, lists and feeds

Branch `fix/review-m1-model`.

| Issue | Problem | Change | Accept when |
|---|---|---|---|
| APP-4 | An empty date becomes 1970. Two posts with one slug: one disappears. A tag with "/" stops the build without naming the post. Any text is accepted as a slug. Drafts cannot be previewed. | Refuse empty and invalid dates. Require lowercase kebab-case slugs and safe tags. Stop on duplicate slugs with `prerenderConflictBehavior: 'error'` in `astro.config.mjs`, which names both files. A check in `getPublishedPosts` comes too late: the loader has already dropped one. Show drafts when `import.meta.env.DEV`. Print a build warning for a future date. | Each case has a fixture that fails, or passes, with a message that names the file. |
| APP-5 | Page numbers push a phone page sideways from about 61 posts. | Show first, current and its neighbours, and last, with gaps marked. | No overflow at 320px with 8 pages. |
| OPS-4 | Pagination, drafts, the sitemap, canonicals, JSON-LD and internal links have no tests. | `scripts/build-fixture.mjs` copies the repo to a temporary folder, runs `npm ci --prefer-offline` there (about 8 seconds here), replaces the posts with generated ones, builds, and runs `playwright.fixture.config.ts` on its own port. Include 78 posts, a draft, a post with no photo, one with no headings, 20 tags, long titles and duplicate headings. Add an internal link and anchor crawl of the real `dist/` to `build-output.spec.ts`. | `npm run test:fixture` passes, and fails when a draft is leaked on purpose. |
| OPS-5 | Two new posts without a tone are both mauve, which breaks a test. | Warn at build time when neighbours share a tone, naming both. | Fixture case. |
| OPS-8 | The feed's `<author>` must be an email address. | Use `dc:creator`, and add `atom:link rel="self"`. Common addresses such as `/feed` and `/rss` are 404; C5 redirects them. | Valid in a feed validator run on the file. |
| DESK-6 | The feed opens as raw XML. | `public/feed.css` through the `stylesheet` option of `@astrojs/rss`, with a line saying what a feed is. Not XSLT, which browsers are removing. | Readable in Chromium and Firefox. |
| OPS-9 | The sitemap has no `lastmod` and leaves out indexable tag pages. | Apply `MIN_INDEXABLE_TAG_POSTS` in the filter; set `lastmod` from the post dates. The config cannot read the content collection, so parse the frontmatter there. | Tested against `dist/`. |
| OPS-10 | Article images load the 1024px file for a 720px column, and the first is lazy. | A rehype plugin sets `sizes` to the column on images in posts, and `loading="eager"` with `fetchpriority="high"` on the first. Tested: Astro keeps all three. | A 1x desktop picks 750w. The first image is eager only if it is near the top of the article. |
| CON-19 | New tags need icons. | Icons for `linux`, `hardware` and `storage`. Keep the old ones until PR 3 merges. | Tag index looks complete. |
| APP-11, APP-12 | Emoji-only headings get an empty id. `toIsoDate` is unused. Page slicing and introductions are duplicated. | Fail the build on an empty heading id. Remove or share the rest. | Check and build pass. |

React (APP-12) stays: it only draws icons at build time and visitors load none of it. Removing it is a separate project.

### T1: Tooling, CI and docs

Branch `fix/review-t1-tooling`.

| Issue | Change | Accept when |
|---|---|---|
| OPS-2 | `check-external-links.mjs` collects links from the built HTML, not the 2026-08 import report. It exits 1 on dead links, retries once, and treats 401, 403 and 429 as "check by hand". Run it weekly in a new `.github/workflows/links.yml`, not on pull requests. Write its report to an ignored folder and delete the committed one. | A dead link in a test page makes it fail. Expect it to report the two known dead links until C3 and C4 land. |
| OPS-1 | After a deploy, a short check of the live site: main pages answer 200, an unknown one 404, and search returns an article. Run it with the weekly link check, and by hand. | Passes against production. |
| OPS-6 | `timeout-minutes: 15` on both CI jobs. | One install took 30 minutes on 2026-12-23. |
| OPS-4 | A CI job for `npm run test:fixture`. | Green once M1 is merged into the same integration branch. |
| OPS-7 | `.github/dependabot.yml`: monthly, grouped, for npm and Actions. Alerts are a setting; see D3. | Valid file. |
| CON-6, OPS-12, CON-4 | `import-medium.mjs`: convert h3 before h4, so h4 does not end up as h2; insert figures with a function, so `$&` in a caption is safe; stop writing `updatedAt` from Medium's last edit. | Tested on a saved feed sample, with no network. |
| OPS-12 | `serve-dist.mjs`: answer 400 to `/%` instead of crashing; serve `.jpeg` as an image. | `curl` on both. |
| OPS-5 | Add `tone`, `heroImage`, `heroAlt` and `updateNote` to the README template. | |
| OPS-11 | README: Latte and Mocha, the real `scripts/`, a Deployment section with the Cloudflare settings from `SPEC.md` 16. SPEC: no longer "deployment pending"; correct file tree. Leave the analytics lines for D1. | Every command in README runs. |
| OPS-14 | Redraw `og-default.png` from the SVG with Instrument Sans, 1200x630. Make `favicon.png` a square, opaque 180x180. | Look at both files. |

### C1 to C4: Articles

These agents correct facts. They do not rewrite the author.

- Keep the original text and tone. Fix what is false, and mark what has aged with a dated note beside it: `> **Update, December 2026:** …`.
- Line numbers are those at `6a71886`. Quotation marks and apostrophes in the articles are curly, which matters when searching.
- Verify every claim against a primary source on the day, and list the source in the report. Sources found in the review are starting points.
- Set `updateNote`, 90 characters at most, and `updatedAt` to the real date of the edit.
- Quoted passages become blockquotes that name and link the source.
- Do not change existing `##` headings, except as listed. Their addresses are linked from elsewhere.
- `##` to `###` keeps the address and is safe.
- Alt text says what the picture shows, not who took it.
- The report shows each change as before and after, so the owner can approve it quickly (D2).

**C1: WSL**, `fix/review-c1-wsl`

- **CON-1 High.** Above the steps: `wsl --install`, restart, done; the steps below are the 2020 way. Add the missing restart and the Windows build needed. Note the end of support for Ubuntu 20.04 and Windows 10, and today's disk limit. ([Install WSL](https://learn.microsoft.com/windows/wsl/install), [disk space](https://learn.microsoft.com/windows/wsl/disk-space))
- **CON-14, MOB-5.** Put each command alone in its block, without `PS C:\WINDOWS\system32>`, and the output in another. In the text, use inline code rather than curly quotes.
- **CON-3.** Quote and credit the passages drawn from other sources at lines 18, 24 and 28, or write them afresh.
- **CON-8.** The benchmark compares WSL 2 with Windows, not with native Ubuntu. Say so, and add a line on slow file access under `/mnt/c`. The chart's alt text should say the Ubuntu shown is WSL 2.
- **CON-10.** WSL does not run Android apps. Correct it, and note that the separate Android subsystem has ended. GUI and GPU support have shipped.
- **CON-16.** The chip pictured is a Microsoft SQ1. **CON-18.** Make the three steps one real list, and the three bold lines that act as headings (78, 82, 90) `###`.
- **CON-17.** "Power shell" → "PowerShell"; "Server,Debian"; "become very popular" → "has become"; "adobe" → "Adobe". Leave the padded brackets in the heading: they set its address.
- **CON-19.** Tags: `linux`, `windows`, `wsl`. Keep `wsl`, which Lighthouse tests.
- **Tests.** `site.spec.ts` 377 and 595 name the five old tags. Read them from `posts.ts` instead.

**C2: Storage**, `fix/review-c2-storage`

- **CON-2 High.** The advice against buying a laptop with an SSD is wrong, and contradicts the article's own conclusion. So is the claim that a hard drive suits a Raspberry Pi as well as an SSD. Correct both. A hybrid drive's flash keeps often-read data, not "memory maps" (line 93). Add a dated note on SSDs without DRAM that borrow system memory, and on NVMe for the Raspberry Pi 5. Mark "Many DRAM-less SSDs die sooner" as unsourced, or remove it.
- **CON-3.** Quote and credit the descriptions drawn from Wikipedia at lines 45, 49, 63 and 77, or write them afresh.
- **CON-7.** The NVMe logo is black on a clear background, and disappears in the dark theme. Give the file a light background.
- **CON-16.** The hard drive is cut in half, not "partially opened" (also in `heroAlt`). The SSD picture labels its DRAM cache; say so.
- **MOB-7.** Split the 265-word paragraph on DRAM into three or four.
- **CON-18.** "Q. Why NVMe ?" and the stray "->"; bare addresses as link text.
- **CON-17.** "ture" → "true"; "always not true"; "it's faster speed" → "its"; "6.0,12"; "raspberry" → "Raspberry Pi"; "We don't talk more about this." The list of flash devices leaves out SSDs.
- **CON-19.** Tags: `hardware`, `storage`.

**C3: Crypto**, `fix/review-c3-crypto`

- **CON-3.** Set the passage from Stephen Diehl at line 28 as a blockquote with his name, and point reference 2 to the [archived essay](https://web.archive.org/web/20220120/https://www.stephendiehl.com/blog/crypto-absurd.html); the original is gone.
- **CON-11.** One dated note: the pandemic was the main cause of the chip shortage, and Ethereum stopped mining in September 2022.
- **CON-16.** Use the `heroAlt` wording for the picture.
- **CON-17.** "is It created" → "is that it created"; "These all things"; "sometimes became" → "sometimes becomes"; "I have few words"; missing spaces in reference 1.
- **CON-19.** Tag: `cryptocurrency`.

**C4: Mobile features**, `fix/review-c4-mobile`

- **CON-9.** eSIM makes a stolen phone harder to hide; it does not mean you can "always track" it. Both AR apps have been withdrawn. The statements about brands and updates have aged.
- **CON-5.** The NFC range at line 62 reads "11/2 in" on the page, and should be 1½ in. The source has a hidden zero-width space and a fraction slash there, so searching for the text will not find it.
- **CON-6.** "Measure App", "Playground AR Stickers" and "Applications" become `###`. The article then has its four features.
- **CON-3.** Quote and credit the passages drawn from Wikipedia at lines 24 and 62 to 70. The Google Doc listing the sources no longer exists.
- **CON-16, CON-18.** Alt text as in C3; six quote boxes that quote nothing; links called "link" and "here"; the bare address at line 78.
- **CON-17.** "There some companies"; "there also companies"; "You check your device can support"; ".." → ":"; "Features That are" → "Features that are" in the title.
- **CON-19.** Tags: `android`, `smartphones`, `hardware`.
- **Tests.** `site.spec.ts` 1249 and 1260 name the old tag and the old "Updated" date. Read both from the post instead.

### C5: About, 404 and redirects

Branch `fix/review-c5-pages`.

- **CON-13.** An "Email" link and a line for corrections (D5). Use the address on the portfolio, no other. Update the test at `site.spec.ts:206`.
- **CON-12.** One sentence: these notes began on Medium and moved here. Say "straight-through processing" in plainer words, or explain it.
- **MOB-9.** The 404 terminal shows `/requested/page` to everyone. Show the real path, set as text and never as HTML, shortened if long. Without JavaScript, use words that do not pretend to be the address. Update the test at `site.spec.ts:1111`, which expects `/requested/page`.
- **CON-19.** The eight tags are `linux`, `windows`, `wsl`, `hardware`, `storage`, `cryptocurrency`, `android` and `smartphones`. Add `public/_redirects`. Cloudflare applies redirects before files, so this must merge with the tag changes, not before. Give each address with and without its last slash, and state 301, as the default is 302:
  - `windows-10` → `windows`; `ubuntu` → `linux`; `ssd`, `hdd` → `storage`; `computers`, `technology` → `hardware`
  - `nokia`, `redmi`, `oneplus` → `smartphones`; `nft`, `bitcoin` → `cryptocurrency`; `guides-and-tutorials` → `/tags/`
  - `/feed`, `/rss` → `/rss.xml`
- **Tests.** In `site.spec.ts:1149`, replace `/tags/guides-and-tutorials/` with `/tags/smartphones/`, which exists before and after.

## 7. Integration and review

The lead does this for PR 1, PR 2 and PR 3.

1. Create `fix/review-ui`, `fix/review-model` or `fix/review-content` from `main`. Merge the package branches one at a time, with `npm run check` and a build after each.
2. Apply the requests agents made for files they do not own. For PR 1 this includes `data-astro-reload` on the feed address in `index.astro`.
3. Update the "Blog UI Notes" in `AGENTS.md`: shelf delay, search correction, sticky contents line, byline, what the arrow means, `updateNote`. Leave the shared section alone unless all three sites change.
4. Run the whole suite in independent parts, side by side:

   ```sh
   PORT=4431 npx playwright test --project=chromium --project=firefox --project=mobile-chrome --workers=3 --output=test-results/a
   PLAYWRIGHT_ALL_BROWSERS=1 PORT=4432 npx playwright test --project=webkit --project=mobile-webkit --workers=2 --output=test-results/b
   ```

   Then run `npm run test:lighthouse` alone, as other work changes its timings.
5. Start two new reviewers who wrote none of the code:
   - **Code review** of the full diff: bugs, listeners left behind after navigation, broken `AGENTS.md` rules, loosened tests.
   - **Use review** in a browser on the Cloudflare preview: repeat each original problem in the PR, at 390 and 1440px, in both themes, with keyboard only and with reduced motion. For PR 3, read all four articles from start to finish and check each source.
6. Fix what they confirm, and have it checked again. Open the PR with screenshots, the IDs closed, and the commands run. Then stop: the owner merges.
7. After the merge, repeat the High items on the live site.

**If something goes wrong:** each PR stands alone and can be reverted. Cloudflare Pages can also roll back to the previous deployment.

### Not covered by automated checks

Someone needs to try these by hand after PR 1: an iPhone and an Android phone (keyboard over search results, sticky contents line), a screen reader, Windows high-contrast mode, and printing from Safari.

## 8. Owner actions

- [ ] **D1:** analytics on or off (OPS-3).
- [ ] **D3, OPS-1:** in the `main` ruleset, require the checks `check and Lighthouse` and the five `e2e (…)`, and the fixture job once it exists.
- [ ] **D3, OPS-7:** review the Dependabot and secret scanning settings.
- [ ] **D4:** canonical links on Medium.
- [ ] **D2:** approve the wording in PR 3.
- [ ] **HSTS:** the domain sends `max-age=0`, which switches it off. Consider turning it on in Cloudflare, starting with a short time. It affects the sister sites too.

**No action:** a Content-Security-Policy, which gives little on a static site with no logins and would need care for inline scripts and Pagefind. Early Hints named the previous deployment's files for a moment after a deploy, then corrected themselves; those files still loaded.

## 9. Coverage

| ID | Package | | ID | Package | | ID | Package |
|---|---|---|---|---|---|---|---|
| DESK-1 | U1 | | APP-1 | U2 | | CON-1 | C1 |
| DESK-2 | U2 | | APP-2 | U1 | | CON-2 | C2 |
| DESK-3 | U3 | | APP-3 | U3 | | CON-3 | C1, C2, C3, C4 |
| DESK-4 | U5 | | APP-4 | M1 | | CON-4 | F0, U4, T1 |
| DESK-5 | U5 | | APP-5 | M1 | | CON-5 | C4 |
| DESK-6 | U1, M1 | | APP-6 | U4 | | CON-6 | C4, T1 |
| DESK-7 | U4, U5 | | APP-7 | U4 | | CON-7 | C2 |
| DESK-8 | U1 | | APP-8 | U5 | | CON-8 | C1 |
| DESK-9 | F0, U2, U4 | | APP-9 | U2 | | CON-9 | C4 |
| MOB-1 | U4, D7 | | APP-10 | U5 | | CON-10 | C1 |
| MOB-2 | U2 | | APP-11 | U1, M1 | | CON-11 | C3 |
| MOB-3 | U2 | | APP-12 | F0, U3, U5, M1 | | CON-12 | U1, C5, D6 |
| MOB-4 | U4, D9 | | OPS-1 | T1, D3 | | CON-13 | C5, D5 |
| MOB-5 | U4, C1 | | OPS-2 | T1 | | CON-14 | C1 |
| MOB-6 | U4 | | OPS-3 | owner, D1 | | CON-15 | U2 |
| MOB-7 | C2 | | OPS-4 | U4, M1, T1 | | CON-16 | C1, C2, C3, C4 |
| MOB-8 | U2 | | OPS-5 | M1, T1 | | CON-17 | C1, C2, C3, C4 |
| MOB-9 | U2, U4, C5 | | OPS-6 | T1 | | CON-18 | C1, C2, C4 |
| A11Y-1 | U3 | | OPS-7 | T1, D3 | | CON-19 | M1, C1 to C5, D11 |
| A11Y-2 | U3 | | OPS-8 | M1, D12 | | CON-20 | none, D10 |
| A11Y-3 | U5 | | OPS-9 | M1 | | | |
| A11Y-4 | U1, D8 | | OPS-10 | M1 | | | |
| A11Y-5 | U1 | | OPS-11 | T1 | | | |
| A11Y-6 | U1, U2, U4 | | OPS-12 | T1 | | | |
| A11Y-7 | U1, U4 | | OPS-13 | U3 | | | |
| A11Y-8 | U2, U3 | | OPS-14 | T1 | | | |
| A11Y-9 | U4 | | | | | | |
| A11Y-10 | U1 | | | | | | |
