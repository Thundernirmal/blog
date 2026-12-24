# Repository Guidelines

## Project Structure & Module Organization

This is a static Astro 7 blog. Application code lives in `src/`: Astro routes are in `src/pages`, shared layouts in `src/layouts`, reusable UI in `src/components`, helpers in `src/lib`, and global styles in `src/styles`. Blog posts belong in `src/content/blog/<slug>/index.md`; keep each post's images in the same directory. Static files such as icons, social images, and Cloudflare headers are in `public/`. Maintenance and import utilities are in `scripts/`, and browser tests are in `tests/e2e/`. Do not commit generated `dist/`, `public/pagefind/`, `.astro/`, or Playwright report directories.

## Build, Test, and Development Commands

Use Node.js 24.24.0+ and npm 10.9+.

- `npm install` installs dependencies; use `npm ci` in CI or for a clean lockfile-based install.
- `npm run dev` starts Astro at `http://localhost:4321` and prepares the local Pagefind index.
- `npm run dev:stop` stops a background Astro development server.
- `npm run check` runs Astro's TypeScript and content validation.
- `npm run build` creates the static site in `dist/` and builds its Pagefind index.
- `npm run test:e2e` runs Playwright tests against the built site.
- `npm run test:fixture` tests a copy of the site built from generated posts.
- `npm test` runs validation, script tests, the production build, and end-to-end tests together.
- `npm run check:external-links` checks outbound links; use `npm run search:sync` after substantial article edits during development.

## Coding Style & Naming Conventions

Use two-space indentation, semicolons, and single quotes in TypeScript/JavaScript, matching the existing code. Keep TypeScript strict and use the `@/*` alias for imports from `src`. Name Astro/React components and layouts in PascalCase, helpers in camelCase, and article directories and slugs in lowercase kebab-case. Prefer accessible semantic HTML and existing Tailwind/shadcn patterns; no separate formatter or linter is configured, so preserve nearby formatting.

## Testing Guidelines

Playwright tests live in `tests/e2e/` and include axe accessibility checks; `tests/scripts/` holds Node tests for the scripts, run by `npm run test:scripts`. Use descriptive behavior-based names such as `search index returns imported articles`. Run `npm test` before submitting changes; for faster iteration use `npm run check` and `npm run test:e2e`. There is no configured coverage threshold. UI changes should include or update route, keyboard, responsive, or accessibility coverage where relevant.

## Commit & Pull Request Guidelines

Use short, imperative commit subjects consistent with history, for example `Add icons to tag buttons` or `Refactor SVG structure`. Keep commits focused. Pull requests should explain the user-visible or technical change, link the relevant issue when one exists, and report validation commands run. Include screenshots or recordings for visual changes and call out content, configuration, or deployment implications.

## Shared UI across Blog, Shell and Portfolio

Keep this section identical in `Thundernirmal/blog`, `Thundernirmal/zsh-web` and `Thundernirmal/Portfolio`. Before changing shared UI, compare the same interaction on the other two sites. If a convention changes, propose matching updates to all three guides and flag any pending work or intentional exception in the PR. Keep site-specific behavior below this section.

- Reuse the existing components and theme tokens. Keep Catppuccin Latte and Mocha, Instrument Sans for UI text and JetBrains Mono for code and terminal accents. Preserve theme selection across reloads.
- Match the existing Lucide icons, stroke weight and label spacing. Use SVG arrows, hide decorative icons from assistive technology and give icon-only controls accessible names.
- Open each link to a different site in a new tab, with `rel="noopener"`, except links in Blog article prose. Show the Lucide up-right arrow after its text, and add the hidden text “(opens in a new tab)”. The arrow always means a new tab. Links within a site and links in Blog article prose stay in the same tab.
- Write the site names with a typographic apostrophe (U+2019): “Nirmal’s Notes” and “Nirmal’s Shell”.
- Keep mobile navigation visible while scrolling, with 44px touch targets and clear space above anchored headings. On desktop, underline the whole active section link, including its icon. Keep the underline inside the header during navigation. Preserve compact layouts and each site's utility controls.
- Preserve visible keyboard focus, shortcuts and reduced-motion behavior. Keep the shared “Back to top” action accessible.
- Before committing a shared UI change, check the affected flow on phone and desktop in both themes. Scroll first, switch sections, use Back and check for clipping or a jumping underline. Run the relevant local tests, review the staged diff for unrelated edits and include screenshots of visible changes in the PR.

## Blog UI Notes

- Articles are one-to-one copies of the Medium originals, by the owner's decision. Do not edit `src/content/blog/`: not the words, tags, quotations or code samples. Fix what surrounds them instead, and say there that they are old.
- Header, navigation and Search utility: `src/components/layout/Header.astro`; active underline: `src/lib/nav-underline.ts`; theme state: `src/lib/theme.ts` with the pre-paint script in `src/layouts/BaseLayout.astro`; “Back to top”: `src/components/layout/Footer.astro`; tokens and header styles: `src/styles/global.css`.
- Layout: `.content-shell` is a 1600px frame with a `--gutter` inset, as on Portfolio and Shell. Page titles use `.page-title` (34px on phones to 68px on desktops) with the introduction directly below, section names `.section-title`, actions `.text-link`, and lists are hairline rows capped by `.reading-width`. No eyebrows, `01 /` numbering, uppercase labels or tag chips in the page body. Keep every grid track `minmax(0, 1fr)` so text at 200% wraps.
- Note colours: each post names a `tone` in its frontmatter, picked from its photograph (`mauve` when unset; the list is in `src/content.config.ts`). `[data-tone]` sets `--tone` to the flavour's raw accent, for edges, light tints and underlines only: Latte's accents are too light for text, so words stay in ink. The one exception is the section names under "Inside the notes", which use `--tone-ink`, the readable version. A note looks the same everywhere, a tint with a solid edge on the left: its book, its article cover, its list row, its Older/Newer cell and its search result. Neighbouring posts should not share a tone. `.tone-ground` repoints the colour tokens for a full-colour ground (the RSS strip), so style anything on one through tokens. `heroImage` is optional, so the shelf, listing and article must all look finished without one.
- Home: `src/pages/index.astro` with `src/styles/home.css`. The shelf shows the newest four posts as books: a spine's height is the note's length, and pointing at or focusing one opens its cover. The pointer has to rest on a book for 120ms, and the open book's `flex-grow` stays far above 1, or the row slides under the pointer and a click opens the wrong note. Phones stack them into a pile. Once the newest note is over a year old, the main button opens the list and a line gives the years of the notes (`src/lib/home.ts`). "Inside the notes" is the sister of Shell's list of commands: each post's title, its own `##` headings large in the post's colour, and a sticky panel showing the picture and opening words of the one pointed at or focused (`src/lib/sections.ts`). Headings keep to columns, since names of several words run together when they flow. A note shows at most six and a link to the rest (or all seven, when only one would be left over). The panel changes after the pointer rests for 100ms, so links crossed on the way to it don't change it, and a click on it opens its section. Touch screens leave the panel out, and it is hidden from assistive technology because it repeats the article. "Browse by topic" shows a few tags with a link to all. All are built from the posts, so never hard-code them. The mauve RSS strip is the page's one closing full-colour ground; keep it a strip.
- Page body layouts change columns with `@container page (min-width: …rem)` on `#main-content`, not viewport queries, so enlarged text drops columns before they squeeze.
- A followed note travels between pages in a view transition: elements carry `data-note` and `data-note-title` with the post's slug, and `src/lib/note-transition.ts` names only the one being opened or returned to. Use each attribute once per post on a page.
- On phones a list row sets only the title beside the photograph, and an article's contents and archive note stay compact, so the text starts on the first screen.
- Articles: the author's name shares the date's line. The closed contents line sticks below the header on narrow pages, names the section in view, and opens over the text without moving it, so `#…` targets keep clear of both bars. A chosen section stays marked until the reader scrolls. A picture shown well below its own size becomes a button that opens it at full size, at the place tapped (`src/components/blog/ImageDialog.astro`). The note above the text gives the article's year, and the link to Medium stands at the end.
- An arrow after a link means that it opens a new tab, and every link that opens one has the arrow and a hidden "(opens in a new tab)". `TextLink` does this. Links inside the articles are the exception: they are part of the copy, so they stay plain and open in the same tab.
- Search is a utility, not a section: it gets a mauve tint in a hairline box when current, never the nav underline, and no visible shortcut key-cap. Ctrl/Cmd+K opens `/search/` (or refocuses the field there), announced only through a platform-aware `aria-keyshortcuts` and title. The shortcut, a mouse click and Enter on the link all focus the field, and what is typed before it is ready is kept (`src/lib/search-focus.ts`); a tap leaves it alone, so no on-screen keyboard opens.
- A view transition's snapshots cover the page and take every click, so `src/lib/theme.ts` ends the transition and passes the click on, with the focus and caret position an editable field would have had. Test this with clicks at screen positions: `element.click()` passes under the snapshots.
- While a view transition runs with a phone's address bar shown, Chrome on Android moves sticky elements up by the bar's height. `src/lib/theme.ts` holds the ones in `stickyParts` in place during a theme change, so add new sticky elements there. No desktop browser shows this, phone emulation included; the test in `tests/e2e/cross-site.spec.ts` imitates the shift.
- `astro:page-load` can come late, for a page the reader has already left, and then a second time for the page on screen. Set each part up once, and do not take the event as proof that something failed to load.
- Back returns focus to a link that was followed by keyboard (`src/lib/focus-return.ts`), without scrolling. Mouse and touch are left as they are.
- Search results come from Pagefind (`src/pages/search.astro`). Pagefind matches shorter words when it does not know one ("docker" finds "do"), so `src/lib/search-query.ts` first corrects the query against the words the articles use, listed in `/search-words.json`. The page says what it searched for instead. After build changes, confirm the index still returns articles; run `npm run search:sync` during development.
- High-contrast mode removes shadows and backgrounds, so focus there is an outline set at the end of `global.css`, and anything told apart by its ground alone needs a border. `print.css` always prints Latte ink on white, without the site's controls: check new page parts on paper.
- In `public/_headers`, give each page's path exactly one `Cache-Control` rule: Pages joins the values of all rules that match, and keeps only the last rule for one path. The social card's address carries a hash of the picture (`src/lib/social-card.ts`), so a new card is never hidden by a cached one.
- Links to `.xml` need `data-astro-reload`, or a browser that downloads the feed leaves "Loading page…" behind.
- Regressions to avoid: the underline jumping or leaving the header on Back/Forward or rapid taps, the phone header wrapping or moving at 320px, headings hidden under the sticky header and theme flashes on navigation.
- UI coverage lives in `tests/e2e/site.spec.ts` and `tests/e2e/site-consistency.spec.ts`. Use `npm run check` and `npm run test:e2e` while iterating (the latter needs a fresh `npm run build`), and `npm test` before submitting. Take article counts, titles and tags from `tests/e2e/posts.ts`, which reads the built feed, so a new article never breaks a test. `npm run test:fixture` builds a copy of the site with generated posts for what the real ones cannot show: many archive pages (`src/pages/blog/[...page].astro`), drafts, and posts the build must refuse. Run it after changes to the content model, lists, feed or sitemap.
