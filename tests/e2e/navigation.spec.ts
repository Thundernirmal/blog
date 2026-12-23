import { expect, test, type Locator, type Page } from '@playwright/test';

// Pending-navigation feedback shared with the sister shell site: the tapped link turns mauve with
// aria-busy, a progress line runs under the header and a polite live region names the page.

const isMobileProject = () => test.info().project.name.startsWith('mobile');

async function press(link: Locator) {
  if (isMobileProject()) await link.tap();
  else await link.click();
}

/** Holds matching document requests until the returned release function is called. */
async function holdDocuments(page: Page, pattern: RegExp) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  // Routing also bypasses the HTTP cache, so a hover prefetch can't satisfy the router early.
  await page.route(pattern, async (route) => {
    await gate;
    await route.continue().catch(() => undefined);
  });
  return release;
}

const progressLine = (header: Locator) => header.evaluate((element) => {
  const style = getComputedStyle(element, '::after');
  return { content: style.content, animation: style.animationName };
});

test('slow navigation acknowledges the latest tap and clears once the page arrives', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/blog/');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

  const header = page.locator('[data-site-header]');
  const status = header.locator('[data-navigation-status]');
  const nav = header.getByRole('navigation', { name: 'Main navigation' });
  const blog = nav.getByRole('link', { name: 'Blog', exact: true });
  const tags = nav.getByRole('link', { name: 'Tags', exact: true });
  const about = nav.getByRole('link', { name: 'About', exact: true });

  await expect(status).toHaveAttribute('aria-live', 'polite');
  await expect(status).toBeEmpty();
  expect((await progressLine(header)).content).toBe('none');

  const release = await holdDocuments(page, /\/(tags|about)\/$/);
  try {
    // Polling alone would also pass if a busy indicator appeared seconds after the click.
    await tags.evaluate((link) => {
      link.addEventListener('click', () => {
        requestAnimationFrame(() => {
          const message = document.querySelector('[data-navigation-status]')?.textContent;
          link.setAttribute('data-first-frame', message ?? '');
        });
      }, { once: true });
    });
    await press(tags);
    await expect(tags).toHaveAttribute('data-first-frame', 'Loading Tags…');
    await expect(status).toHaveText('Loading Tags…');
    await expect(tags).toHaveAttribute('aria-busy', 'true');
    await expect(header).toHaveAttribute('data-navigation-pending', '');
    expect((await progressLine(header)).content).not.toBe('none');
    // Reduced motion keeps the line static.
    expect((await progressLine(header)).animation).toBe('none');
    // The current section keeps its underline until the new page replaces it.
    await expect(blog).toHaveAttribute('aria-current', 'page');
    await expect(blog.locator('[data-nav-underline]')).toBeVisible();
    await expect(page).toHaveURL(/\/blog\/$/);

    // A second tap replaces the first: only the latest target is busy and announced.
    await press(about);
    await expect(status).toHaveText('Loading About…');
    await expect(tags).not.toHaveAttribute('aria-busy');
    await expect(about).toHaveAttribute('aria-busy', 'true');
  } finally {
    release();
  }

  await expect(page).toHaveURL(/\/about\/$/);
  const current = page.locator('[data-site-header] nav').getByRole('link', { name: 'About', exact: true });
  await expect(current).toHaveAttribute('aria-current', 'page');
  await expect(current).not.toHaveAttribute('aria-busy');
  await expect(page.locator('[data-site-header] [data-navigation-status]')).toBeEmpty();
  await expect(page.locator('[data-site-header]')).not.toHaveAttribute('data-navigation-pending');
  expect((await progressLine(page.locator('[data-site-header]'))).content).toBe('none');

  await page.goBack();
  await expect(page).toHaveURL(/\/blog\/$/);
  await expect(page.locator('[data-site-header] [data-navigation-status]')).toBeEmpty();
  await expect(page.locator('[data-site-header] a[aria-busy]')).toHaveCount(0);
  await expect(page.locator('[data-site-header] nav').getByRole('link', { name: 'Blog', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('the progress line animates when motion is allowed', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/blog/');
  const header = page.locator('[data-site-header]');
  const release = await holdDocuments(page, /\/tags\/$/);
  try {
    await press(header.getByRole('link', { name: 'Tags', exact: true }));
    await expect(header).toHaveAttribute('data-navigation-pending', '');
    expect((await progressLine(header)).animation).toBe('navigation-progress');
  } finally {
    release();
  }
  await expect(page).toHaveURL(/\/tags\/$/);
  await expect(page.locator('[data-site-header]')).not.toHaveAttribute('data-navigation-pending');
});

test('links outside the header announce a generic loading message', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/blog/');
  const article = page.locator('main a[href^="/blog/"]:not([href="/blog/"])').first();
  const href = await article.getAttribute('href');
  expect(href).toBeTruthy();
  const release = await holdDocuments(page, new RegExp(`${href!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
  try {
    await press(article);
    await expect(page.locator('[data-site-header] [data-navigation-status]')).toHaveText('Loading page…');
    await expect(article).toHaveAttribute('aria-busy', 'true');
  } finally {
    release();
  }
  await expect(page.locator('article h1')).toBeVisible();
  await expect(page.locator('[data-site-header] [data-navigation-status]')).toBeEmpty();
});

test('the search shortcut shows the same pending feedback on the Search link', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/blog/');
  const header = page.locator('[data-site-header]');
  const release = await holdDocuments(page, /\/search\/$/);
  try {
    await page.keyboard.press('Control+K');
    await expect(header.locator('[data-navigation-status]')).toHaveText('Loading Search articles…');
    await expect(header.locator('[data-search-link]')).toHaveAttribute('aria-busy', 'true');
    // Search stays a utility: busy tints it, but it never gains the section underline.
    await expect(header.locator('[data-search-link] [data-nav-underline]')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page).toHaveURL(/\/search\/$/);
  await expect(page.locator('pagefind-input input')).toBeFocused();
});

test('pending feedback keeps the phone header on one row at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/blog/');
  const header = page.locator('[data-site-header]');
  const before = await header.boundingBox();
  const release = await holdDocuments(page, /\/about\/$/);
  try {
    await press(header.getByRole('link', { name: 'About', exact: true }));
    await expect(header).toHaveAttribute('data-navigation-pending', '');
    const during = await header.boundingBox();
    expect(during?.height).toBe(before?.height);
    expect(during?.y).toBe(before?.y);
  } finally {
    release();
  }
  await expect(page).toHaveURL(/\/about\/$/);
});

test('search feedback lasts until the field is usable and clearing the query updates history', async ({ page }) => {
  await page.goto('/');
  const release = await holdDocuments(page, /\/_astro\/search\.[^/]+\.js$/);
  try {
    await press(page.locator('[data-search-link]'));
    await expect(page).toHaveURL(/\/search\/$/);
    await expect(page.locator('[data-navigation-status]')).toHaveText('Loading search…');
  } finally {
    release();
  }
  const field = page.locator('pagefind-input input');
  await expect(field).toBeVisible();
  await expect(page.locator('[data-navigation-status]')).toBeEmpty();
  await field.fill('WSL');
  await expect(page.locator('pagefind-results')).toContainText('Windows Subsystem for Linux');
  await press(page.locator('.pf-input-clear'));
  await expect(page).toHaveURL(/\/search\/$/);
  await field.fill('Linux');
  await field.press('Escape');
  await expect(page).toHaveURL(/\/search\/$/);
  await page.goBack();
  await expect(page).toHaveURL(/^https?:\/\/[^/]+\/$/);
});

test.describe('with a touch screen', () => {
  test.use({ hasTouch: true });

  test('an interrupted shortcut does not move focus on a later Search visit', async ({ page }) => {
    await page.goto('/');
    const release = await holdDocuments(page, /\/search\/$/);
    try {
      await page.keyboard.press('Control+K');
      await expect(page.locator('[data-search-link]')).toHaveAttribute('aria-busy', 'true');
      await press(page.locator('header a[href="/tags/"]'));
      await expect(page).toHaveURL(/\/tags\/$/);
    } finally {
      release();
    }
    // A tap opens Search without focusing the field, so only a leftover shortcut could.
    await page.locator('[data-search-link]').tap();
    const field = page.locator('pagefind-input input');
    await expect(field).toHaveAttribute('name', 'q');
    await expect(field).not.toBeFocused();
  });
});
