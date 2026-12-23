import { expect, test, type Page } from '@playwright/test';
import { countLabel, getArchiveLine, getOpening, getPictureFiles } from '../../src/lib/home';
import { SHELF_SIZE } from './posts';

const isDesktop = (page: Page) => (page.viewportSize()?.width ?? 0) >= 960;
const books = (page: Page) => page.locator('.shelf > li');
const widths = (page: Page) => books(page).evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().width)));
const openBook = async (page: Page) => {
  const all = await widths(page);
  return all.indexOf(Math.max(...all));
};
/** Waits out every book's movement, its delay included. */
const shelfSettled = (page: Page) => page.locator('.shelf').evaluate(async (shelf) => {
  while (shelf.getAnimations({ subtree: true }).length > 0) {
    await Promise.allSettled(shelf.getAnimations({ subtree: true }).map((animation) => animation.finished));
  }
});

// WCAG 1.4.12: a reader's own text spacing.
const TEXT_SPACING = '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }';

for (const target of Array.from({ length: SHELF_SIZE - 1 }, (_, index) => index + 1)) {
  test(`book ${target + 1} opens at whatever speed the pointer reaches it, and a click follows it`, async ({ page }) => {
    test.skip(!isDesktop(page));
    await page.goto('/');
    test.skip(await books(page).count() <= target, 'Needs more books');
    for (const time of [0, 80, 160, 320]) {
      await page.mouse.move(5, 5);
      await expect.poll(() => openBook(page)).toBe(0);
      await shelfSettled(page);
      const cover = (await books(page).first().boundingBox())!;
      const spine = (await books(page).nth(target).boundingBox())!;
      const y = cover.y + cover.height * 0.6;
      const from = cover.x + cover.width / 2;
      const to = spine.x + spine.width * 0.6;
      await page.mouse.move(from, y);
      const steps = Math.max(1, Math.round(time / 16));
      for (let step = 1; step <= steps; step += 1) {
        await page.mouse.move(from + ((to - from) * step) / steps, y);
        await page.waitForTimeout(time / steps);
      }
      await shelfSettled(page);
      expect(await openBook(page), `reached in ${time}ms`).toBe(target);
    }
    const href = (await books(page).nth(target).getByRole('link').getAttribute('href'))!;
    await page.mouse.down();
    await page.mouse.up();
    await expect(page).toHaveURL((url) => url.pathname === href);
  });
}

test('a pointer resting between two books keeps the one it came from open', async ({ page }) => {
  test.skip(!isDesktop(page));
  await page.goto('/');
  test.skip(await books(page).count() < 2, 'Needs two books');
  for (const from of [0, 1]) {
    await books(page).nth(from).hover();
    await expect.poll(() => openBook(page)).toBe(from);
    await shelfSettled(page);
    const first = (await books(page).nth(0).boundingBox())!;
    const second = (await books(page).nth(1).boundingBox())!;
    const right = first.x + first.width;
    expect(second.x - right).toBeGreaterThan(2);
    await page.mouse.move((right + second.x) / 2, second.y + second.height - 40, { steps: 6 });
    await shelfSettled(page);
    expect(await books(page).evaluateAll((items) => items.findIndex((item) => item.matches(':hover')))).toBe(from);
    expect(await openBook(page)).toBe(from);
  }
});

test('passing over a book and returning moves nothing', async ({ page }) => {
  test.skip(!isDesktop(page));
  await page.goto('/');
  const delay = () => books(page).first().evaluate((book) => getComputedStyle(book).transitionDelay);
  await page.mouse.move(5, 5);
  expect(await delay(), 'the keyboard never waits').toMatch(/^0s/);
  await books(page).first().hover();
  expect(await delay()).toMatch(/^0\.12s/);
  // A longer delay, so a slow machine is back in time too.
  await page.addStyleTag({ content: '.shelf:hover { --wait: 10s !important; }' });
  await shelfSettled(page);
  const before = await widths(page);
  await books(page).last().hover();
  expect(await widths(page)).toEqual(before);
  await books(page).first().hover();
  expect(await widths(page)).toEqual(before);
  // Back where it began, so nothing is waiting to move either.
  expect(await page.locator('.shelf').evaluate((shelf) => shelf.getAnimations({ subtree: true }).length)).toBe(0);
});

test('the newest book is open from the first frame', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as Window & { firstFrames?: string[] };
    const frames: string[] = (state.firstFrames = []);
    const record = () => {
      const book = document.querySelector('.shelf > li');
      if (book) frames.push(`${Math.round(book.getBoundingClientRect().width)}px, cover ${getComputedStyle(book.querySelector('.shelf-cover')!).opacity}`);
      if (frames.length < 30) requestAnimationFrame(record);
    };
    requestAnimationFrame(record);
  });
  await page.goto('/');
  const frames = () => page.evaluate(() => (window as Window & { firstFrames?: string[] }).firstFrames!);
  await expect.poll(async () => (await frames()).length).toBe(30);
  expect(new Set(await frames()).size, (await frames()).join('\n')).toBe(1);
});

test('the title keeps one line, and wider text spacing wraps it instead of running off a phone', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const lines = () => page.locator('h1').evaluate((title) => Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight)));
  for (const width of [320, 340, 360, 375, 390, 412, 430, 480, 667, 960, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await lines(), `${width}px`).toBe(1);
  }
  await page.addStyleTag({ content: TEXT_SPACING });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}px`).toBeLessThanOrEqual(0);
  }
});

test('titles on the spines are never cut through a line', async ({ page }) => {
  test.skip(!isDesktop(page));
  await page.goto('/');
  const check = async () => {
    for (const title of await page.locator('.shelf-spine-title').all()) {
      const { width, line } = await title.evaluate((node) => ({ width: node.getBoundingClientRect().width, line: parseFloat(getComputedStyle(node).lineHeight) }));
      expect(width).toBeGreaterThanOrEqual(line - 1);
      expect(Math.abs(width / line - Math.round(width / line)), `${width}px of ${line}px lines`).toBeLessThan(0.05);
    }
  };
  await check();
  await page.addStyleTag({ content: TEXT_SPACING });
  await check();
});

test('books keep their edges in high contrast', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit has no forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/');
  for (const note of await page.locator('.shelf-note').all()) {
    await expect(note).toHaveCSS('border-top-style', 'solid');
    await expect(note).toHaveCSS('border-top-width', '1px');
  }
});

test('each note under "Inside the notes" is a heading with its own list', async ({ page }) => {
  await page.goto('/');
  const section = page.getByRole('region', { name: 'Inside the notes' });
  test.skip(await section.count() === 0, 'No article has sections');
  const levels = await page.locator('main :is(h1, h2, h3, h4)').evaluateAll((headings) => headings.map((heading) => Number(heading.tagName[1])));
  expect(levels[0]).toBe(1);
  for (const [index, level] of levels.entries()) expect(level - (levels[index - 1] ?? 0), levels.join(' ')).toBeLessThanOrEqual(1);
  const notes = section.locator('.inside-notes > div');
  expect(await notes.count()).toBeGreaterThan(0);
  await expect(section.getByRole('heading', { level: 3 })).toHaveCount(await notes.count());
  for (const note of await notes.all()) {
    await expect(note.locator('h3 + ul > li > a').first()).toBeVisible();
  }
});

test('a preview stays while the pointer crosses other links to reach it, and a click opens its section', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1200);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const links = page.locator('[data-section]');
  test.skip(await links.count() < 2, 'Needs two sections');
  // The first of a row, with another link between it and the panel.
  await links.first().scrollIntoViewIfNeeded();
  const link = links.first();
  const name = page.locator('[data-look]:visible .inside-name');
  await link.hover();
  const text = (await link.textContent())!;
  await expect(name).toHaveText(text);
  const start = (await link.boundingBox())!;
  const panel = (await page.locator('.inside-look').boundingBox())!;
  const y = start.y + start.height / 2;
  await page.mouse.move(panel.x + 60, Math.max(y, panel.y + 20), { steps: 40 });
  // Longer than the wait before a preview changes.
  await page.waitForTimeout(300);
  await expect(name).toHaveText(text);
  await page.mouse.down();
  await page.mouse.up();
  const href = (await link.getAttribute('href'))!;
  await expect(page).toHaveURL((url) => `${url.pathname}${url.hash}` === href);
});

test('the feed strip says what the address is for, and has no dead button without JavaScript', async ({ page, browser, baseURL }) => {
  await page.goto('/');
  const section = page.getByRole('region', { name: 'RSS feed' });
  await expect(section).toContainText('Paste this address into your feed reader.');
  // The router can't swap in XML.
  await expect(section.locator('.home-feed-address')).toHaveAttribute('data-astro-reload', '');
  await expect(section.locator('[data-feed-copy]')).toBeVisible();

  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  const plain = await context.newPage();
  await plain.goto('/');
  await expect(plain.locator('.home-feed-address')).toBeVisible();
  await expect(plain.locator('[data-feed-copy]')).toBeHidden();
  await context.close();
});

test('the opening explains itself once the newest note is over a year old', () => {
  const now = new Date('2026-12-23T00:00:00Z');
  const note = (date: string, originalUrl?: string) => ({ publishedAt: new Date(date), originalUrl });
  const medium = 'https://medium.com/@someone/a-note';
  expect(getArchiveLine([], now)).toBeUndefined();
  expect(getArchiveLine([note('2026-11-01', medium), note('2020-03-27', medium)], now)).toBeUndefined();
  expect(getArchiveLine([note('2025-12-24', medium)], now), 'not quite a year').toBeUndefined();
  expect(getArchiveLine([note('2025-12-22', medium)], now)).toBe('Notes from 2025, first published on Medium.');
  expect(getArchiveLine([note('2022-01-25', medium), note('2020-03-27', medium)], now)).toBe('Notes from 2020 to 2022, first published on Medium.');
  expect(getArchiveLine([note('2022-01-25'), note('2020-03-27', medium)], now), 'not all from Medium').toBe('Notes from 2020 to 2022.');
});

test('counts read well when there is only one', () => {
  expect(countLabel(1, 'article')).toBe('1 article');
  expect(countLabel(4, 'article')).toBe('All 4 articles');
});

test('the look inside a section keeps words whole and finds its pictures', () => {
  expect(getOpening('<p><em>emph</em>asis, <a href="/">a link</a>.</p>')).toBe('emphasis, a link.');
  expect(getOpening('<p>One<br>two</p>')).toBe('One two.');
  expect(getOpening('<p>Some of them:</p><ul><li>one</li><li><p>two</p></li></ul>')).toBe('Some of them: one, two');
  expect(getOpening('<p class="image-caption">A caption</p><p>Words</p>')).toBe('Words.');
  const image = (src: string) => `<img __ASTRO_IMAGE_="{&#x22;src&#x22;:&#x22;${src}&#x22;,&#x22;alt&#x22;:&#x22;&#x22;}">`;
  expect(getPictureFiles(image('./image-01.png') + image('image-02.png'))).toEqual(['image-01.png', 'image-02.png']);
});
