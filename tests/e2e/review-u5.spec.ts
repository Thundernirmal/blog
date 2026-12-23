import { expect, test, type Page, type Route } from '@playwright/test';
import { expectScroll, scrollSettled } from './scroll';

// Header and navigation: typing straight into Search, focus on Back, the feed, other tabs, the footer year.

const searchField = (page: Page) => page.locator('pagefind-input input');
const status = (page: Page) => page.locator('[data-site-header] [data-navigation-status]');

/** Holds matching requests until the returned function is called. */
async function hold(page: Page, pattern: RegExp) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(pattern, async (route) => {
    await gate;
    await route.continue().catch(() => undefined);
  });
  return release;
}

const searchPage = /\/search\/$/;
const searchScript = /\/_astro\/search\.[^/]+\.js$/;

for (const pause of [0, 100, 300]) {
  test(`typing ${pause}ms after the search shortcut keeps every letter`, async ({ page }) => {
    await page.goto('/blog/');
    await page.keyboard.press('Control+K');
    // The pause is what is being tested: it moves the first letter through the page change.
    await page.waitForTimeout(pause);
    await page.keyboard.type('nvme speed', { delay: 20 });
    await expect(searchField(page)).toBeFocused();
    await expect(searchField(page)).toHaveValue('nvme speed');
    await expect(page).toHaveURL(/\/search\/\?q=nvme\+speed$/);
    await expect(page.locator('pagefind-results')).toContainText('computer storage');
  });
}

test('letters typed while the search page and its script are slow all arrive, in order', async ({ page }) => {
  await page.goto('/blog/');
  const releasePage = await hold(page, searchPage);
  const releaseScript = await hold(page, searchScript);
  try {
    await page.keyboard.press('Control+K');
    await expect(status(page)).toHaveText('Loading Search articles…');
    await page.keyboard.type('nvmx');
    await page.keyboard.press('Backspace');
    // A second shortcut starts again without losing them.
    await page.keyboard.press('Control+K');
    releasePage();
    await expect(page).toHaveURL(searchPage);
    await expect(status(page)).toHaveText('Loading search…');
    await page.keyboard.type('e sp');
  } finally {
    releasePage();
    releaseScript();
  }
  await page.keyboard.type('eed');
  await expect(searchField(page)).toHaveValue('nvme speed');
  await page.keyboard.type('s');
  await expect(searchField(page)).toHaveValue('nvme speeds');
});

test('the late scripts of the article just left do not lose what is typed for Search', async ({ page }) => {
  await page.goto('/blog/');
  const releaseArticle = await hold(page, /\/_astro\/(?!search\.)[^/]+\.js$/);
  const releasePage = await hold(page, searchPage);
  const releaseScript = await hold(page, searchScript);
  try {
    await page.locator('main a[href^="/blog/"]').last().click();
    await expect(page.locator('article h1')).toBeAttached();
    const articleLoaded = page.evaluate(() => new Promise<void>((resolve) =>
      document.addEventListener('astro:page-load', () => resolve(), { once: true })));
    await page.keyboard.press('Control+K');
    await page.keyboard.type('nv');
    releasePage();
    await expect(page).toHaveURL(searchPage);
    await expect(status(page)).toHaveText('Loading search…');
    releaseArticle();
    await articleLoaded;
    await expect(status(page)).toHaveText('Loading search…');
    await page.keyboard.type('me');
  } finally {
    releaseArticle();
    releasePage();
    releaseScript();
  }
  await expect(searchField(page)).toHaveValue('nvme');
});

test('scripts of an article that arrive before the search page do not lose what is typed', async ({ page }) => {
  await page.goto('/blog/');
  const releaseArticle = await hold(page, /\/_astro\/(?!search\.)[^/]+\.js$/);
  const releasePage = await hold(page, searchPage);
  try {
    await page.locator('main a[href^="/blog/"]').last().click();
    await expect(page.locator('article h1')).toBeAttached();
    const articleLoaded = page.evaluate(() => new Promise<void>((resolve) =>
      document.addEventListener('astro:page-load', () => resolve(), { once: true })));
    await page.keyboard.press('Control+K');
    await page.keyboard.type('nv');
    releaseArticle();
    await articleLoaded;
    await page.keyboard.type('me');
  } finally {
    releaseArticle();
    releasePage();
  }
  await expect(searchField(page)).toHaveValue('nvme');
});

/** Whether the page gets letters and Space, and not the search that is opening. */
const keysReachPage = (page: Page) => page.evaluate(() => [' ', 'a'].every((key) =>
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))));

test('when the search script fails, the page says so and has its keys back, even before it has loaded', async ({ page }) => {
  // A picture that never arrives holds back the page's load event.
  await page.route(/\/_astro\/[^/]+\.(?:webp|avif|png|jpe?g)$/, () => undefined);
  await page.route(searchScript, (route) => route.abort());
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-theme');
  await expect(async () => {
    await page.keyboard.press('Control+K');
    await expect(page).toHaveURL(searchPage, { timeout: 2000 });
  }).toPass();
  await expect(status(page)).toHaveText("Couldn't load search. Try again.");
  expect(await keysReachPage(page)).toBe(true);
});

for (const [problem, answer] of [
  ['is missing', (route: Route) => route.abort()],
  ['throws', (route: Route) => route.fulfill({ contentType: 'text/javascript', body: 'throw new Error("broken")' })],
] as const) {
  test(`a search script that ${problem} is reported on every try`, async ({ page }) => {
    await page.goto('/blog/');
    await page.route(searchScript, answer);
    const failed = async () => {
      await expect(status(page)).toHaveText("Couldn't load search. Try again.");
      expect(await keysReachPage(page)).toBe(true);
    };
    await page.keyboard.press('Control+K');
    await failed();
    const reopened = page.evaluate(() => new Promise<void>((resolve) =>
      document.addEventListener('astro:after-swap', () => resolve(), { once: true })));
    await page.keyboard.press('Control+K');
    await reopened;
    await failed();
    await page.goBack();
    await expect(page).toHaveURL(/\/blog\/$/);
    await page.goForward();
    await failed();
    // A browser may keep the broken script it was given, but asks again for one that never came. Then Search works.
    if (problem === 'throws') return;
    await page.unroute(searchScript);
    await page.keyboard.press('Control+K');
    await page.keyboard.type('wsl');
    await expect(searchField(page)).toBeFocused();
    await expect(searchField(page)).toHaveValue('wsl');
  });
}

test('a search that comes back on a later visit runs the query in its address', async ({ page }) => {
  await page.goto('/blog/');
  await page.route(searchScript, (route) => route.abort());
  await page.evaluate(() => {
    const link = Object.assign(document.createElement('a'), { href: '/search/?q=wsl', textContent: 'wsl' });
    document.querySelector('main')!.append(link);
    link.click();
  });
  await expect(status(page)).toHaveText("Couldn't load search. Try again.");
  await page.goBack();
  await expect(page).toHaveURL(/\/blog\/$/);
  await page.unroute(searchScript);
  await page.goForward();
  await expect(searchField(page)).toHaveValue('wsl');
  // The site's own rows carry the note's colour.
  await expect(page.locator('.pf-result [data-tone]').first()).toBeVisible();
});

test('an error page in place of Search gives the keys back', async ({ page }) => {
  await page.goto('/blog/');
  await page.route(searchPage, (route) => route.fulfill({ path: 'dist/404.html', status: 200, contentType: 'text/html' }));
  await page.keyboard.press('Control+K');
  await expect(page.locator('main h1')).toHaveText('Path not found.');
  expect(await keysReachPage(page)).toBe(true);
});

test('a Search that never opens gives the keys back after a while', async ({ page }) => {
  await page.clock.install();
  await page.goto('/blog/');
  const release = await hold(page, searchPage);
  try {
    await page.keyboard.press('Control+K');
    await expect(status(page)).toHaveText('Loading Search articles…');
    expect(await keysReachPage(page)).toBe(false);
    await page.clock.runFor(16_000);
    expect(await keysReachPage(page)).toBe(true);
  } finally {
    release();
  }
});

test('while Search opens, Enter follows no link, Escape drops the text and other keys are left alone', async ({ page }) => {
  await page.goto('/blog/');
  const release = await hold(page, searchPage);
  try {
    await page.locator('main a[href^="/blog/"]').last().focus();
    await page.keyboard.press('Control+K');
    await expect(status(page)).toHaveText('Loading Search articles…');
    const taken = await page.evaluate(() => {
      const press = (key: string, init: KeyboardEventInit = {}) =>
        !document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
      return {
        letter: press('a'),
        shortcut: press('a', { ctrlKey: true }),
        appleShortcut: press('a', { metaKey: true }),
        composing: press('a', { isComposing: true }),
        tab: press('Tab'),
        arrow: press('ArrowDown'),
      };
    });
    expect(taken).toEqual({ letter: true, shortcut: false, appleShortcut: false, composing: false, tab: false, arrow: false });
    await page.keyboard.press('Enter');
    await expect(status(page)).toHaveText('Loading Search articles…');
    await page.keyboard.press('Escape');
    await page.keyboard.type('wsl');
  } finally {
    release();
  }
  await expect(searchField(page)).toHaveValue('wsl');
});

test('going elsewhere drops what was typed for Search', async ({ page }) => {
  await page.goto('/blog/');
  const release = await hold(page, searchPage);
  try {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('nvme');
    await page.locator('[data-site-header] a[href="/tags/"]').click();
    await expect(page).toHaveURL(/\/tags\/$/);
  } finally {
    release();
  }
  // Keys belong to the page again, so Space scrolls it.
  expect(await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })))).toBe(true);
  await page.keyboard.press('Control+K');
  await expect(searchField(page)).toBeFocused();
  await expect(searchField(page)).toHaveValue('');
});

test('a link within the page cancels Search and gives the keys back to the page', async ({ page }) => {
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  const release = await hold(page, searchPage);
  try {
    await page.keyboard.press('Control+K');
    await expect(status(page)).toHaveText('Loading Search articles…');
    await page.evaluate(() => document.querySelector<HTMLAnchorElement>('[data-toc-link]')!.click());
    await expect(page).toHaveURL(/#.+$/);
    const keptByPage = () => page.evaluate(() => [' ', 'a', 'Backspace'].map((key) =>
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))));
    await expect.poll(keptByPage).toEqual([true, true, true]);
  } finally {
    release();
  }
});

test('the Search link opens ready to type by mouse and by keyboard', async ({ page }) => {
  const link = page.locator('[data-search-link]');
  await page.goto('/blog/');
  await link.click();
  await expect(page).toHaveURL(searchPage);
  await expect(searchField(page)).toBeFocused();

  await page.goto('/blog/');
  await link.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.type('nvme speed');
  await expect(searchField(page)).toBeFocused();
  await expect(searchField(page)).toHaveValue('nvme speed');
});

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('tapping Search leaves the field alone, so no keyboard opens', async ({ page }) => {
    await page.goto('/blog/');
    await page.locator('[data-search-link]').tap();
    // The search script names the field as it sets up, which is when it would take focus.
    await expect(searchField(page)).toHaveAttribute('name', 'q');
    await expect(searchField(page)).not.toBeFocused();
  });
});

test('Back returns focus to a link followed by keyboard, in the same place on screen', async ({ page }) => {
  await page.goto('/blog/');
  const row = page.locator('main a[href^="/blog/"]').last();
  const href = await row.getAttribute('href');
  await row.focus();
  const left = await scrollSettled(page);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await page.goBack();
  await expect(page).toHaveURL(/\/blog\/$/);
  await expect(row).toBeFocused();
  await expectScroll(page, left);

  // Going forward and back again finds the same row, and a click by mouse then forgets it.
  await page.goForward();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await page.goBack();
  await expect(row).toBeFocused();
  await row.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await page.goBack();
  await expect(page).toHaveURL(/\/blog\/$/);
  await expect(page.locator('[data-site-header] a[aria-current="page"]')).toHaveText('Blog');
  await scrollSettled(page);
  await expect(page.locator('body')).toBeFocused();
});

test('Back to search results returns focus to the result followed by keyboard', async ({ page }) => {
  await page.goto('/search/?q=windows');
  const result = page.locator('.pf-result-link').last();
  await expect(result).toBeVisible();
  await result.focus();
  const href = await result.evaluate((link: HTMLAnchorElement) => link.href);
  await page.keyboard.press('Enter');
  await expect(page.locator('article h1')).toBeVisible();
  await page.goBack();
  await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLAnchorElement | null)?.href)).toBe(href);
});

test('a browser that downloads the feed is not left loading', async ({ page }) => {
  await page.route('**/rss.xml', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'content-disposition': 'attachment; filename="rss.xml"' } });
  });
  await page.goto('/about/');
  for (const place of ['main', 'footer']) {
    // WebKit reports no download for a routed response, so wait for the browser's own request instead.
    const opened = page.waitForResponse((response) => response.url().endsWith('/rss.xml') && response.request().isNavigationRequest());
    await page.locator(`${place} a[href="/rss.xml"]`).click();
    await opened;
    await expect(page.locator('[data-navigation-pending]')).toHaveCount(0);
    await expect(status(page)).toBeEmpty();
    await expect(page).toHaveURL(/\/about\/$/);
  }
});

test('a theme chosen in one tab reaches the others', async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/blog/');
  const other = await context.newPage();
  await other.emulateMedia({ colorScheme: 'light' });
  await other.goto('/about/');
  await expect(other.locator('html')).toHaveAttribute('data-theme', 'latte');

  await page.locator('[data-theme-toggle]').click();
  await expect(other.locator('html')).toHaveAttribute('data-theme', 'mocha');
  await expect(other.locator('[data-theme-toggle]')).toHaveAttribute('aria-pressed', 'true');
  await expect(other.locator('html')).not.toHaveClass(/theme-switching/);

  // Without a stored choice every tab follows the system again.
  await page.evaluate(() => localStorage.clear());
  await expect(other.locator('html')).toHaveAttribute('data-theme', 'latte');
});

test('the footer year moves on without a new build, and never back', async ({ page }) => {
  const year = page.locator('[data-footer-year]');
  await page.goto('/about/');
  const built = Number(await year.textContent());

  await page.clock.setFixedTime(new Date(`${built + 1}-01-02T12:00:00Z`));
  await page.reload();
  await expect(year).toHaveText(String(built + 1));
  await page.locator('[data-site-header] a[href="/tags/"]').click();
  await expect(page).toHaveURL(/\/tags\/$/);
  await expect(year).toHaveText(String(built + 1));

  await page.clock.setFixedTime(new Date(`${built - 1}-06-02T12:00:00Z`));
  await page.goto('/about/');
  await expect(year).toHaveText(String(built));
});

test('in the header, text links and footer, an arrow means a new tab', async ({ page }) => {
  for (const route of ['/', '/about/']) {
    await page.goto(route);
    const links = await page.locator('header a, footer a, a.text-link').evaluateAll((all) => all.map((link) => ({
      name: link.textContent?.trim(),
      arrow: Boolean(link.querySelector('.external-icon')),
      newTab: link.getAttribute('target') === '_blank',
      announced: Boolean(link.textContent?.includes('(opens in a new tab)')),
    })));
    expect(links.length).toBeGreaterThan(5);
    expect(links.filter(({ arrow, newTab, announced }) => arrow !== newTab || newTab !== announced)).toEqual([]);
  }
});
