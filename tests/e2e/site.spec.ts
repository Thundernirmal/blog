import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { buttonVariants } from '../../src/components/ui/button';
import { MIN_INDEXABLE_TAG_POSTS, POSTS_PER_PAGE } from '../../src/config';
import { countLabel } from '../../src/lib/home';
import { publishedPosts, SHELF_SIZE, tagCounts } from './posts';
import { expectScroll, followInPlace, scrollSettled } from './scroll';

const coreRoutes = [
  '/',
  '/blog/',
  '/blog/windows-subsystem-for-linux-wsl/',
  '/tags/',
  '/about/',
  '/search/',
  '/404.html',
];

// Both Catppuccin flavours are audited: Latte accents are darkened for contrast, Mocha's are not.
for (const colorScheme of ['light', 'dark'] as const) {
  for (const route of coreRoutes) {
    test(`${route} has no serious accessibility violations in ${colorScheme} mode`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme });
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible();
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(results.violations.filter(({ impact }) => impact === 'critical' || impact === 'serious')).toEqual([]);
    });
  }
}

for (const [scheme, theme, hex, rgb] of [
  ['light', 'latte', '#eff1f5', 'rgb(239, 241, 245)'],
  ['dark', 'mocha', '#1e1e2e', 'rgb(30, 30, 46)'],
] as const) {
  test(`browser chrome follows a ${scheme} system scheme with Catppuccin ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'light dark');
    for (const meta of await page.locator('meta[name="theme-color"]').all()) await expect(meta).toHaveAttribute('content', hex);
    const colors = await page.evaluate(() => ({
      html: getComputedStyle(document.documentElement).backgroundColor,
      body: getComputedStyle(document.body).backgroundColor,
      scheme: getComputedStyle(document.documentElement).colorScheme,
    }));
    expect(colors).toEqual({ html: rgb, body: rgb, scheme });
  });
}

test('a stored theme overrides the system scheme and survives client-side navigation', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('theme', 'mocha'));
  await page.goto('/');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'mocha');
  await page.locator('[data-site-header]').getByRole('link', { name: 'Tags', exact: true }).click();
  await expect(page).toHaveURL(/\/tags\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(html).toHaveAttribute('data-theme', 'mocha');
  for (const meta of await page.locator('meta[name="theme-color"]').all()) await expect(meta).toHaveAttribute('content', '#1e1e2e');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(30, 30, 46)');
});

test('the header toggle switches, persists, and carries the theme across navigation', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const html = page.locator('html');
  const toggle = page.locator('[data-site-header]').getByRole('button', { name: 'Dark theme', exact: true });
  await expect(html).toHaveAttribute('data-theme', 'latte');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(html).toHaveAttribute('data-theme', 'mocha');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(html).not.toHaveClass(/theme-switching/);
  expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('mocha');
  await page.locator('[data-site-header]').getByRole('link', { name: 'About', exact: true }).click();
  await expect(page).toHaveURL(/\/about\/$/);
  await expect(page.getByRole('heading', { name: 'About', level: 1 })).toBeVisible();
  await expect(html).toHaveAttribute('data-theme', 'mocha');
  const swappedToggle = page.locator('[data-site-header]').getByRole('button', { name: 'Dark theme', exact: true });
  await expect(swappedToggle).toHaveAttribute('aria-pressed', 'true');
  await swappedToggle.focus();
  await page.keyboard.press('Enter');
  await expect(html).toHaveAttribute('data-theme', 'latte');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'latte');
  expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('latte');
});

test('rapid theme toggles settle on the last choice with the tooltip in step', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/tags/');
  const toggle = page.locator('[data-theme-toggle]');
  await expect(toggle).toHaveAttribute('title', 'Switch to dark theme');
  // Three clicks inside one reveal: each supersedes the last, and the odd count lands on Mocha.
  for (let index = 0; index < 3; index++) await toggle.click({ delay: 10 });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'mocha');
  await expect(page.locator('html')).not.toHaveClass(/theme-switching/);
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle).toHaveAttribute('title', 'Switch to light theme');
  expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('mocha');
});

test('without JavaScript the system scheme applies and the inert toggle stays hidden', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme');
  // The toggle needs a script to act, so it stays hidden rather than inert.
  await expect(page.locator('[data-theme-toggle]')).toBeHidden();
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(30, 30, 46)');
  await context.close();
});

test('without a stored theme, a live system scheme change switches the theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'latte');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'mocha');
});

test('code blocks follow the page flavour', async ({ page }) => {
  for (const [scheme, theme] of [['light', 'latte'], ['dark', 'mocha']] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/blog/windows-subsystem-for-linux-wsl/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const code = page.locator('.expressive-code pre').first();
    await expect(code).toBeVisible();
    const background = await code.evaluate((node) => getComputedStyle(node).backgroundColor);
    expect(background, `${theme} code background`).toBe(theme === 'latte' ? 'rgb(239, 241, 245)' : 'rgb(30, 30, 46)');
  }
});

test('navigation exposes the current section', async ({ page }) => {
  await page.goto('/blog/');
  await expect(page.getByRole('link', { name: 'Blog', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('only the current page carries the mauve nav underline, and hover changes colour alone', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/tags/');
  const header = page.locator('[data-site-header]');
  const underline = header.locator('.site-nav-underline');
  await expect(underline).toHaveCount(1);
  const current = header.getByRole('link', { name: 'Tags', exact: true });
  await expect(current.locator('.site-nav-underline')).toHaveCount(1);
  const styles = await current.evaluate((link) => {
    const line = link.querySelector('.site-nav-underline')!;
    return { text: getComputedStyle(link).color, line: getComputedStyle(line).backgroundColor, height: getComputedStyle(line).height, name: getComputedStyle(line).viewTransitionName };
  });
  expect(styles.line).toBe(styles.text);
  expect(styles.height).toBe('2px');
  // It slides inside the header rather than as a separate view-transition snapshot.
  expect(styles.name).toBe('none');

  if ((page.viewportSize()?.width ?? 0) >= 640) {
    const about = header.getByRole('link', { name: 'About', exact: true });
    const before = await about.evaluate((link) => getComputedStyle(link).color);
    await about.hover();
    await expect.poll(() => about.evaluate((link) => getComputedStyle(link).color)).not.toBe(before);
    await expect(header.locator('.site-nav-underline')).toHaveCount(1);
  }

  // The home page has no section link of its own, so no underline at all.
  await page.goto('/');
  await expect(page.locator('[data-site-header] .site-nav-underline')).toHaveCount(0);
});

test('the header rule appears once the page scrolls under it', async ({ page }) => {
  for (const route of ['/', '/blog/windows-subsystem-for-linux-wsl/']) {
    await page.goto(route);
    const header = page.locator('[data-site-header]');
    await expect(header).not.toHaveAttribute('data-scrolled');
    expect(await header.evaluate((node) => getComputedStyle(node).borderBottomColor), route).toBe('rgba(0, 0, 0, 0)');
    await page.evaluate(() => window.scrollTo(0, 200));
    await expect(header).toHaveAttribute('data-scrolled', '');
    await expect.poll(() => header.evaluate((node) => getComputedStyle(node).borderBottomColor), { message: route }).not.toBe('rgba(0, 0, 0, 0)');
  }
});

test('SEO metadata keeps utility and thin archive pages out of search', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Nirmal’s Notes — Linux, Software & Hardware');
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);

  await page.goto('/search/');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');

  const counts = [...tagCounts()];
  const thin = counts.find(([, count]) => count < MIN_INDEXABLE_TAG_POSTS);
  const full = counts.find(([, count]) => count >= MIN_INDEXABLE_TAG_POSTS);
  expect(thin ?? full).toBeDefined();
  if (thin) {
    await page.goto(`/tags/${thin[0]}/`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  }
  if (full) {
    await page.goto(`/tags/${full[0]}/`);
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  }
});

test('the about page reflects the current profile and portfolio variants', async ({ page }) => {
  await page.goto('/about/');

  await expect(page.getByRole('heading', { name: 'Nirmal Katariya' })).toBeVisible();
  await expect(page.getByText('I’m a systems engineer in site reliability', { exact: false })).toBeVisible();
  await expect(page.getByText(/Goldman|Capgemini/i)).toHaveCount(0);
  await expect(page.getByText('SRE, SLOs & SLIs, Prometheus, Alertmanager, BigQuery, Linux, and Python')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Personal Site' })).toHaveAttribute('href', 'https://nirmalkatariya.com');
  // Named parts beside their text, separated by rules rather than boxed.
  await expect(page.locator('.split-section')).toHaveCount(2);
  // Mail opens in the reader's mail app, so these links are not marked as leaving the site.
  for (const name of ['Email', 'Tell me']) {
    const link = page.locator('main').getByRole('link', { name, exact: true });
    await expect(link).toHaveAttribute('href', 'mailto:contact@nirmalkatariya.com');
    await expect(link).not.toHaveAttribute('target');
  }
  // Off-site links say so: a trailing Lucide ArrowUpRight and a new-tab note for screen readers.
  for (const name of ['Personal Site', 'Retro Site', 'GitHub', 'Medium']) {
    const link = page.locator('main').getByRole('link', { name: `${name} (opens in a new tab)` });
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link.locator('svg.lucide-arrow-up-right')).toHaveCount(1);
    await expect(link).not.toContainText('↗');
  }
  await expect(page.getByRole('link', { name: 'Retro Site' })).toHaveAttribute('href', 'https://retro.nirmalkatariya.com');
});

test('navigation keeps its position between long and short routes', async ({ page }) => {
  await page.goto('/blog/');
  const blogNavigation = await page.getByRole('navigation', { name: 'Main navigation' }).boundingBox();

  await page.locator('header a[href="/tags/"]').click();
  await expect(page).toHaveURL(/\/tags\/$/);
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(navigation).toBeVisible();
  const tagsNavigation = await navigation.boundingBox();

  expect(await page.locator('html').evaluate((element) => getComputedStyle(element).scrollbarGutter)).toBe('stable');
  expect(tagsNavigation?.x).toBe(blogNavigation?.x);
});

test('the home header reveals its brand after the hero title scrolls away', async ({ page }) => {
  // Short enough that the title can leave the screen, however little the page holds.
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 400 });
  await page.goto('/');
  const brand = page.locator('[data-scroll-brand]');
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });

  await expect(brand).toHaveAttribute('aria-hidden', 'true');
  await expect(navigation).toHaveAttribute('data-brand-visible', 'false');

  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight }));
  await expect(brand).not.toHaveAttribute('aria-hidden', 'true');
  await expect(navigation).toHaveAttribute('data-brand-visible', 'true');

  await page.evaluate(() => window.scrollTo({ top: 0 }));
  await expect(brand).toHaveAttribute('aria-hidden', 'true');
  await expect(navigation).toHaveAttribute('data-brand-visible', 'false');
});

test('content is visible on load and only blocks scrolling in from below get the entrance', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto('/blog/');

  const rows = page.locator('.post-list > .post-row');
  await expect(rows).toHaveCount(Math.min(publishedPosts().length, POSTS_PER_PAGE));
  // Nothing on screen when the page appears is animated or faded.
  await expect(rows.first()).toBeVisible();
  expect(await rows.first().evaluate((node) => [getComputedStyle(node).animationName, getComputedStyle(node).opacity])).toEqual(['none', '1']);

  // The last row starts well below the fold; scrolling down to it plays the short "content-enter" animation once.
  const last = rows.last();
  // Record the animation's name and starting frame, so a keyframes name clash that swaps in another animation fails.
  await last.evaluate((node) => {
    new MutationObserver(() => {
      if (!node.hasAttribute('data-enter')) return;
      const effect = node.getAnimations()[0]?.effect as KeyframeEffect | undefined;
      const from = effect?.getKeyframes()[0];
      (window as Window & { entered?: string }).entered = `${getComputedStyle(node).animationName} ${from?.opacity} ${from?.translate}`;
    }).observe(node, { attributes: true, attributeFilter: ['data-enter'] });
  });
  // Scroll in small steps, as a reader would; a single jump lands the row in the upper half, where it stays still.
  // Each step waits two frames, so the intersection observer reports before the next step even under load.
  for (let step = 0; step < 40; step++) {
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          window.scrollBy({ top: 60, behavior: 'instant' });
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        }),
    );
  }
  await expect.poll(() => page.evaluate(() => (window as Window & { entered?: string }).entered)).toBe('content-enter 0.65 0px 7px');
  await expect(last).not.toHaveAttribute('data-enter');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  for (let step = 0; step < 20; step++) {
    await page.evaluate(() => window.scrollBy({ top: 120, behavior: 'instant' }));
    await page.waitForTimeout(20);
  }
  await page.waitForTimeout(400);
  expect(await page.locator('[data-enter]').count()).toBe(0);
});

test('the mobile header stays in view with a stable height at every scroll position', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 640);

  await page.goto('/');
  const header = page.locator('[data-site-header]');
  const initial = await header.evaluate((element) => element.getBoundingClientRect().toJSON());

  for (const y of [300, 220, 1200, 0]) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await expect.poll(() => header.evaluate((element) => element.getBoundingClientRect().top)).toBe(0);
    expect(await header.evaluate((element) => element.getBoundingClientRect().height)).toBe(initial.height);
  }
  await expect(header).not.toHaveAttribute('data-scroll-state');
});

test('mobile article anchors remain visible below the header', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 640);

  await page.goto('/blog/windows-subsystem-for-linux-wsl/#installing-wsl');
  const positions = await page.evaluate(() => {
    const header = document.querySelector<HTMLElement>('[data-site-header]')?.getBoundingClientRect();
    const heading = document.querySelector<HTMLElement>('#installing-wsl')?.getBoundingClientRect();
    return { headerBottom: header?.bottom ?? 0, headingTop: heading?.top ?? 0 };
  });

  expect(positions.headingTop).toBeGreaterThanOrEqual(positions.headerBottom + 8);
});

test('tag links carry an icon across the site', async ({ page }) => {
  for (const route of ['/tags/', '/blog/', '/blog/windows-subsystem-for-linux-wsl/']) {
    await page.goto(route);
    const tagLinks = page.locator('a[href^="/tags/"]:not([href="/tags/"])');
    await expect(tagLinks.first(), `${route} should display tag links`).toBeVisible();
    expect(await tagLinks.count(), `${route} should display tag links`).toBeGreaterThan(0);

    for (const tagLink of await tagLinks.all()) {
      await expect(tagLink.locator('svg'), `${route} tag links should include an icon`).toHaveCount(1);
    }
  }
});

test('internal links use Astro client-side routing', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    (window as Window & { clientRouterMarker?: boolean }).clientRouterMarker = true;
  });

  await page.getByRole('link', { name: 'Blog', exact: true }).click();
  await expect(page).toHaveURL(/\/blog\/$/);
  await expect(page.getByRole('link', { name: 'Blog', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect.poll(() => page.evaluate(() => (window as Window & { clientRouterMarker?: boolean }).clientRouterMarker)).toBe(true);

  // Clicks are ignored while the previous navigation's view transition is still running (in WebKit its
  // overlay takes them), so wait for Astro to mark it finished, then retry until one lands. A retry
  // clicks only while no navigation is under way, so a slow one is never restarted.
  await expect(page.locator('html')).not.toHaveAttribute('data-astro-transition', /.*/, { timeout: 15_000 });
  await expect(async () => {
    const navigating = await page.evaluate(() => document.documentElement.hasAttribute('data-astro-transition'));
    if (!navigating) await page.locator('.post-row-title a').first().click({ timeout: 2_000 });
    await expect(page).toHaveURL(/\/blog\/[^/]+\/$/, { timeout: 3_000 });
  }).toPass({ timeout: 25_000 });
  await expect(page.locator('article h1')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as Window & { clientRouterMarker?: boolean }).clientRouterMarker)).toBe(true);
});

test('the search index returns imported articles', async ({ page }) => {
  await page.goto('/search/');
  const search = page.locator('pagefind-input input');
  await search.fill('WSL');
  await expect(page).toHaveURL(/\?q=WSL$/);
  await expect(page.locator('pagefind-results')).toContainText('Windows Subsystem for Linux');
  await expect(page.locator('pagefind-results')).toContainText('June 2, 2020');
  await expect(page.locator('pagefind-results')).toContainText(/Tags: windows.*android.*windows-10.*ubuntu.*wsl/);
  await page.reload();
  await expect(page.locator('pagefind-results')).toContainText('Windows Subsystem for Linux');
});

test('the search shortcut navigates and hands off focus', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Control+K');
  await expect(page).toHaveURL(/\/search\/$/);
  await expect(page.locator('pagefind-input input')).toBeFocused();

  await page.getByRole('link', { name: 'Blog', exact: true }).click();
  await page.keyboard.press('Control+K');
  await expect(page).toHaveURL(/\/search\/$/);
  await expect(page.locator('pagefind-input input')).toBeFocused();
});

test('the search shortcut on the search page keeps the query and refocuses the field', async ({ page }) => {
  await page.goto('/search/?q=WSL');
  const field = page.locator('pagefind-input input');
  await expect(page.locator('pagefind-results')).toContainText('Windows Subsystem for Linux');
  await page.locator('h1').click();
  await page.keyboard.press('Control+K');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('WSL');
  await expect(page).toHaveURL(/\/search\/\?q=WSL$/);
  expect(await field.evaluate((input: HTMLInputElement) => [input.selectionStart, input.selectionEnd])).toEqual([0, 3]);
});

test('the search link names the platform shortcut, as on the portfolio, and keeps it across navigation', async ({ page }) => {
  await page.goto('/blog/');
  const isApple = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
  const search = page.locator('[data-site-header] [data-search-link]');
  await expect(search).toHaveAttribute('aria-keyshortcuts', isApple ? 'Meta+K' : 'Control+K');
  await expect(search).toHaveAttribute('title', `Search articles (${isApple ? '⌘K' : 'Ctrl+K'})`);
  // It survives client-side navigation, where the header is swapped in.
  await page.locator('[data-site-header]').getByRole('link', { name: 'Tags', exact: true }).click();
  await expect(page).toHaveURL(/\/tags\/$/);
  await expect(page.locator('[data-site-header] [data-search-link]')).toHaveAttribute('title', `Search articles (${isApple ? '⌘K' : 'Ctrl+K'})`);
});

test('back to top returns to the top without leaving a fragment in the address', async ({ page }) => {
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  const link = page.getByRole('contentinfo').getByRole('link', { name: 'Back to top' });
  await link.scrollIntoViewIfNeeded();
  await link.click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page).toHaveURL(/\/blog\/windows-subsystem-for-linux-wsl\/$/);
  await expect(page.locator('#top')).toBeFocused();
  // Its focus hand-off is temporary, so ordinary clicks never land on the page wrapper.
  await page.keyboard.press('Tab');
  await expect(page.locator('#top')).not.toHaveAttribute('tabindex');

  await page.goto('/404.html');
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Back to top' })).toHaveCount(0);
});

test('the skip link moves focus to the main content', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
});

test('core routes do not overflow the viewport', async ({ page }) => {
  for (const route of coreRoutes) {
    await page.goto(route);
    const dimensions = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
    }));
    expect(dimensions.documentWidth, `${route} should fit the viewport`).toBeLessThanOrEqual(dimensions.viewportWidth);
  }
});

test('core routes fit common phone widths and mobile landscape', async ({ page }) => {
  const viewports = [
    { width: 320, height: 800 },
    { width: 360, height: 800 },
    { width: 390, height: 844 },
    { width: 430, height: 932 },
    { width: 667, height: 375 },
  ];

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    for (const route of ['/', '/blog/', '/blog/windows-subsystem-for-linux-wsl/', '/tags/', '/search/']) {
      await page.goto(route);
      const dimensions = await page.evaluate(() => ({
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: document.documentElement.clientWidth,
      }));
      expect(dimensions.documentWidth, `${route} should fit ${viewport.width}×${viewport.height}`).toBeLessThanOrEqual(dimensions.viewportWidth);
    }
  }
});

test('primary mobile controls have touch-friendly targets', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 640);
  // Rows slide in on load, and WebKit reports sub-pixel sizes mid-transform; measure at rest.
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await page.goto('/blog/');
  const controls = [
    page.getByRole('link', { name: 'Home', exact: true }),
    page.locator('a[href^="/tags/"]:not([href="/tags/"])').first(),
    page.getByRole('contentinfo').getByRole('link', { name: 'RSS' }),
  ];

  for (const control of controls) {
    const box = await control.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }

  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  const summaryBox = await page.locator('details[data-table-of-contents] summary').boundingBox();
  expect(summaryBox?.height ?? 0).toBeGreaterThanOrEqual(44);
});

test('imported article images load from the local build', async ({ page }) => {
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  const images = page.locator('.article-prose img');
  await expect(images).toHaveCount(8);

  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(image).toHaveAttribute('srcset', /\w/);
    await expect(image).toHaveAttribute('sizes', /\w/);
  }
});

test('the table of contents uses the right responsive control', async ({ page }) => {
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    const disclosure = page.locator('details').filter({ hasText: 'On This Page' });
    await expect(disclosure).toBeVisible();
    await disclosure.locator('summary').click();
    await expect(disclosure.getByRole('link', { name: 'Installing WSL' })).toBeVisible();
    await disclosure.getByRole('link', { name: 'Installing WSL' }).click();
    await expect(disclosure).not.toHaveAttribute('open', '');
  } else {
    await expect(page.getByRole('navigation', { name: 'On this page' })).toBeVisible();
  }
});

test('a section chosen from the phone contents list lands just below the contents line', async ({ page }) => {
  // With motion on, as the list folding away is what once carried the heading out of view.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const id of ['timeline', 'wsl-1-vs-wsl-2']) {
      await page.goto('/blog/windows-subsystem-for-linux-wsl/');
      const disclosure = page.locator('details[data-table-of-contents]');
      await disclosure.locator('summary').click();
      const link = disclosure.locator(`a[href="#${id}"]`);
      await expect(link).toBeVisible();
      // Wait for the list to finish unfolding, as a reader choosing from it would.
      await disclosure.evaluate((node) => Promise.all(node.getAnimations({ subtree: true }).map((animation) => animation.finished)));
      await link.click();
      await expect(page).toHaveURL(new RegExp(`#${id}$`));
      await expect(disclosure).not.toHaveAttribute('open');
      const gap = () => page.evaluate((target) => document.getElementById(target)!.getBoundingClientRect().top
        - document.querySelector('details[data-table-of-contents] > summary')!.getBoundingClientRect().bottom, id);
      // Settled: in place, and still there once everything has stopped moving.
      await expect.poll(gap, { message: `${id} at ${width}px` }).toBeLessThanOrEqual(40);
      await page.waitForTimeout(700);
      const settled = await gap();
      expect(settled, `${id} at ${width}px`).toBeGreaterThanOrEqual(8);
      expect(settled, `${id} at ${width}px`).toBeLessThanOrEqual(40);
    }
  }
});

test('the table of contents highlights the section in view', async ({ page }) => {
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  const tableOfContents = (page.viewportSize()?.width ?? 0) < 1024
    ? page.locator('details[data-table-of-contents]')
    : page.locator('nav[data-table-of-contents]');

  await expect(tableOfContents.locator('a[href="#timeline"]')).toHaveAttribute('aria-current', 'location');
  // The contents line names no section until the text reaches one.
  await expect(page.locator('[data-toc-current]')).toHaveText('');

  await page.locator('#wsl-1-vs-wsl-2').evaluate((heading) => heading.scrollIntoView({ block: 'start' }));
  await expect(tableOfContents.locator('a[href="#wsl-1-vs-wsl-2"]')).toHaveAttribute('aria-current', 'location');
  await expect(page.locator('[data-toc-current]').first()).toHaveText('WSL 1 vs WSL 2');

  await page.locator('#references').evaluate((heading) => heading.scrollIntoView({ block: 'start' }));
  await expect(tableOfContents.locator('a[href="#references"]')).toHaveAttribute('aria-current', 'location');
});

test('one marker follows the section in view down the contents rail', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1024);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  // How far the marker sits from the current link, top and bottom.
  const offset = () => page.locator('.toc-list').evaluate((rail) => {
    const marker = getComputedStyle(rail, '::before');
    const link = rail.querySelector<HTMLElement>('[aria-current="location"]')!;
    return [parseFloat(marker.translate.split(' ')[1] ?? '0') - link.offsetTop, parseFloat(marker.height) - link.offsetHeight].map(Math.round);
  });
  await expect.poll(offset).toEqual([0, 0]);
  await page.locator('#references').evaluate((heading) => heading.scrollIntoView({ block: 'start' }));
  await expect(page.locator('.toc-list a[href="#references"]')).toHaveAttribute('aria-current', 'location');
  await expect.poll(offset).toEqual([0, 0]);
});

test('article pages expose complete sharing metadata', async ({ page }) => {
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');

  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/_astro\//);
  await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', /^\d+$/);
  await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', /^\d+$/);
  await expect(page.locator('meta[property="og:image:type"]')).toHaveAttribute('content', /^image\//);
  await expect(page.locator('meta[name="twitter:image:alt"]')).toHaveAttribute('content', /Linux distributions available for WSL/);
  await expect(page.locator('meta[property="article:author"]')).toHaveAttribute('content', 'https://nirmalkatariya.com');
  await expect(page.locator('meta[property="article:tag"]')).toHaveCount(5);
});

test('the share control copies the article URL when native sharing is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          (window as Window & { copiedArticleUrl?: string }).copiedArticleUrl = value;
        },
      },
    });
  });
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');

  // The share script binds after load; a click that lands first does nothing, so retry until it responds.
  await expect(async () => {
    await page.locator('[data-share-button]').click();
    await expect(page.getByRole('button', { name: 'Link Copied' })).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect.poll(() => page.evaluate(() => (window as Window & { copiedArticleUrl?: string }).copiedArticleUrl)).toMatch(/\/blog\/windows-subsystem-for-linux-wsl\/$/);
});

test('the share control offers the link to copy by hand when the clipboard refuses', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')) },
    });
    // The copy-command fallback refuses too, so no route to the clipboard is left.
    Object.defineProperty(document, 'execCommand', { configurable: true, value: () => false });
  });
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  const dialog = page.getByRole('dialog', { name: /Clipboard unavailable/ });

  await expect(async () => {
    await page.locator('[data-share-button]').click();
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass();
  const field = dialog.getByRole('textbox', { name: 'Article link' });
  await expect(field).toHaveValue(/\/blog\/windows-subsystem-for-linux-wsl\/$/);
  await expect(field).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-share-button]')).toBeFocused();
});

test('the desktop table of contents does not scroll horizontally', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1024);
  await page.goto('/blog/noobs-point-of-view-on-cryptocurrency/');
  const tableOfContents = page.locator('nav[data-table-of-contents]');

  await expect(tableOfContents).toBeVisible();
  const dimensions = await tableOfContents.evaluate(({ clientWidth, scrollWidth }) => ({ clientWidth, scrollWidth }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
});

test('the home shelf shows the newest articles, each linked under its own title', async ({ page }) => {
  await page.goto('/');
  // The hero ends in the portfolio's mauve period, hidden from the heading's accessible name.
  await expect(page.getByRole('heading', { level: 1, name: 'Nirmal’s Notes', exact: true })).toBeVisible();
  await expect(page.locator('#home-page-header h1 [aria-hidden="true"]')).toHaveText('.');
  const posts = publishedPosts();
  const newest = posts.slice(0, SHELF_SIZE);
  const notes = page.getByRole('list', { name: 'Latest articles' }).getByRole('link');
  await expect(notes).toHaveCount(newest.length);
  for (const [index, { title, date, path }] of newest.entries()) {
    const note = notes.nth(index);
    await expect(note).toHaveAttribute('href', path);
    // The title set along the spine repeats the cover's, so each link is announced once.
    const name = `${title} ${date} · `.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await expect(note).toHaveAccessibleName(new RegExp(`^${name}\\d+ min read$`));
  }
  // Which of the two shows depends on the newest note's age when the site was built.
  const browse = page.getByRole('link', { name: 'Browse the notes', exact: true });
  if (await browse.count() > 0) {
    await expect(browse).toHaveAttribute('href', '/blog/');
    await expect(page.locator('.home-offer')).toContainText(/Notes from \d{4}/);
  } else {
    await expect(page.getByRole('link', { name: `Read the latest: ${newest[0]!.title}`, exact: true })).toHaveAttribute('href', newest[0]!.path);
    await expect(page.getByRole('link', { name: countLabel(posts.length, 'article'), exact: true })).toHaveAttribute('href', '/blog/');
  }
});

test('pointing at or tabbing to a spine opens that book and closes the others', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 960);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const books = page.locator('.shelf > li');
  const count = await books.count();
  test.skip(count < 3, 'Needs three books');
  const open = () => books.evaluateAll((items) => items.flatMap((item, index) => (item.getBoundingClientRect().width > 150 ? [index] : [])));
  const shelf = await page.locator('.shelf').boundingBox();
  expect(await open()).toEqual([0]);

  await books.nth(2).hover();
  await expect.poll(open).toEqual([2]);
  await expect(books.nth(2).locator('.shelf-cover')).toHaveCSS('opacity', '1');

  // The pointer wins over focus, so two are never open at once.
  await books.nth(1).locator('a').focus();
  expect(await open()).toEqual([2]);
  await page.mouse.move(5, 400);
  await expect.poll(open).toEqual([1]);
  expect(await page.locator('.shelf').boundingBox(), 'the shelf itself never changes size').toEqual(shelf);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the focus ring on every book reaches 3:1 against the page in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/');
    await page.keyboard.press('Tab');
    const notes = page.locator('.shelf-note');
    for (const note of await notes.all()) {
      await note.focus();
      const ring = await note.evaluate((node) => {
        const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
        const luminance = (color: string) => {
          context.fillStyle = color;
          context.fillRect(0, 0, 1, 1);
          const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((value) => {
            const channel = value / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
        };
        const style = getComputedStyle(node);
        const [first, second] = [luminance(style.outlineColor), luminance(getComputedStyle(document.body).backgroundColor)];
        return { style: style.outlineStyle, width: style.outlineWidth, contrast: (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05) };
      });
      expect(ring).toMatchObject({ style: 'solid', width: '3px' });
      expect(ring.contrast).toBeGreaterThanOrEqual(3);
    }
  });
}

test('phones stack the shelf into a pile with one photograph at most', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 640);
  await page.goto('/');
  const books = page.locator('.shelf > li');
  await expect(books.locator('img:visible')).toHaveCount(await books.first().locator('img').count());
  let bottom = 0;
  for (const book of await books.all()) {
    const box = (await book.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.y).toBeGreaterThanOrEqual(bottom);
    bottom = box.y + box.height;
  }
});

test('the home page lists what each note covers, with links that reach a heading that exists', async ({ page, request }) => {
  await page.goto('/');
  const notes = page.locator('.inside-notes > div');
  test.skip(await notes.count() === 0, 'No article has sections');
  const paths = new Map(publishedPosts().map(({ title, path }) => [title, path]));
  for (const note of await notes.all()) {
    const title = note.getByRole('heading', { level: 3 }).getByRole('link');
    const path = paths.get((await title.textContent())!)!;
    await expect(title).toHaveAttribute('href', path);
    const html = await (await request.get(path)).text();
    const hrefs = await note.locator('[data-section]').evaluateAll((links) => links.map((link) => link.getAttribute('href')!));
    expect(hrefs.length).toBeGreaterThan(0);
    // A long note stops at six and links to the rest; one over is shown rather than hidden behind "1 more".
    expect(hrefs.length).toBeLessThanOrEqual(7);
    const more = note.locator('.inside-more a');
    if (await more.count() > 0) {
      expect(hrefs).toHaveLength(6);
      await expect(more).toHaveAttribute('href', path);
      await expect(more).toHaveText(/^([2-9]|\d{2,}) more sections in /);
    }
    for (const href of hrefs) {
      expect(href.split('#')[0]).toBe(path);
      expect(html, href).toContain(`id="${href.split('#')[1]}"`);
    }
  }
  for (const link of await page.locator('.inside-notes a').all()) {
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
});

test('pointing at or tabbing to a section shows a look inside it, and nothing moves', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1200);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const links = page.locator('[data-section]');
  test.skip(await links.count() < 2, 'Needs two sections');
  const panel = page.locator('.inside-look');
  const shown = panel.locator('[data-look]:visible');
  await expect(shown).toHaveCount(1);
  // Only the picture on show has loaded until someone points at a section.
  await expect(panel.locator('img:visible')).toHaveCount(await shown.locator('img').count());
  await links.first().scrollIntoViewIfNeeded();
  const size = (await panel.boundingBox())!;

  for (const link of await links.all()) {
    await link.hover();
    await expect(shown).toHaveCount(1);
    await expect(shown.locator('.inside-name')).toHaveText((await link.textContent())!);
    await expect(shown.locator('.inside-opening')).toHaveText(/\w{2}/);
    const { width, height } = (await panel.boundingBox())!;
    expect(Math.abs(width - size.width) + Math.abs(height - size.height)).toBeLessThan(1);
  }
  // Focus wins, even though reaching it scrolls other sections under the resting pointer.
  await page.locator('.inside h3 a').first().focus();
  await page.keyboard.press('Tab');
  await expect(links.first()).toBeFocused();
  await page.waitForTimeout(300);
  await expect(shown.locator('.inside-name')).toHaveText((await links.first().textContent())!);
});

test('phones and touch screens leave the look inside a section out', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 640);
  await page.goto('/');
  await expect(page.locator('.inside-look')).toBeHidden();
  await expect(page.locator('.inside-look img:visible')).toHaveCount(0);
});

test('Back returns to the section link that was followed', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 500 });
  await page.goto('/');
  const link = page.locator('[data-section]').last();
  test.skip(await link.count() === 0, 'No article has sections');
  await link.scrollIntoViewIfNeeded();
  const before = await scrollSettled(page);
  expect(before).toBeGreaterThan(0);
  const href = (await link.getAttribute('href'))!;
  await link.click();
  await expect(page).toHaveURL((url) => `${url.pathname}${url.hash}` === href);
  await expect(page.locator('article h1')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(link).toBeInViewport({ timeout: 15_000 });
  expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThanOrEqual(2);
});

test('Back, Forward and reload return an article to where it was left', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Short enough that even the briefest note scrolls.
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 420 });
  await page.goto('/blog/');
  await followInPlace(page, `main a[href="${publishedPosts()[0]!.path}"]`);
  await expect(page.locator('article h1')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, (document.documentElement.scrollHeight - innerHeight) / 2));
  const left = await scrollSettled(page);
  expect(left).toBeGreaterThan(0);

  await page.reload();
  await expectScroll(page, left);
  await followInPlace(page, '[data-site-header] a[href="/tags/"]');
  await expect(page.getByRole('heading', { level: 1, name: 'Tags' })).toBeVisible();
  await expectScroll(page, 0);
  await page.goBack();
  await expect(page.locator('article h1')).toBeAttached();
  await expectScroll(page, left);
  await page.goBack();
  await expect(page).toHaveURL(/\/blog\/$/);
  await expect(page.locator('article h1')).toHaveCount(0);
  await page.goForward();
  await expect(page.locator('article h1')).toBeAttached();
  await expectScroll(page, left);
});

for (const query of ['?q=a', '?utm_source=email&q=a']) {
  test(`Back, Forward and reload return search results to where they were left (${query})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: page.viewportSize()!.width, height: 420 });
    await page.goto('/');
    await page.goto(`/search/${query}`);
    // Every result has a row from the start; Pagefind fills each one in as it nears the screen.
    await expect(page.locator('.pf-result')).toHaveCount(publishedPosts().length);
    await expect(page.locator('.search-topics')).toBeHidden();
    await page.locator('.pf-result').last().scrollIntoViewIfNeeded();
    await expect(page.locator('.pf-result').last().locator('.pf-result-link')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const left = await scrollSettled(page);
    expect(left).toBeGreaterThan(0);
    // The same offset is not enough: rows of other heights above it would move what was on screen.
    const href = (await page.locator('.pf-result').last().locator('.pf-result-link').getAttribute('href'))!;
    const link = page.locator(`.pf-result-link[href="${href}"]`);
    const top = (await link.boundingBox())!.y;
    const expectRestored = async () => {
      await expect(link).toBeVisible();
      await expectScroll(page, left);
      await expect.poll(async () => Math.abs((await link.boundingBox())!.y - top)).toBeLessThanOrEqual(2);
    };

    await page.reload();
    await expectRestored();
    await followInPlace(page, `.pf-result-link[href="${href}"]`);
    await expect(page.locator('article h1')).toBeVisible();
    await page.goBack();
    await expectRestored();
    // A reloaded article never loaded the search page's own script.
    await page.goForward();
    await expect(page.locator('article h1')).toBeAttached();
    await page.reload();
    await expect(page.locator('article h1')).toBeAttached();
    await page.goBack();
    await expectRestored();
    await followInPlace(page, '[data-site-header] a[href="/tags/"]');
    await expect(page.getByRole('heading', { level: 1, name: 'Tags' })).toBeVisible();
    await followInPlace(page, '[data-site-header] a[href="/about/"]');
    await expect(page).toHaveURL(/\/about\/$/);
    await page.evaluate(() => history.go(-2));
    await expectRestored();
    await page.goBack();
    await expect(page).toHaveURL(/^https?:\/\/[^/]+\/$/);
    await page.goForward();
    await expectRestored();
  });
}

test('Back returns to the same place in the results while the article is still loading its scripts', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 420 });
  await page.route(/\/_astro\/.*\.js/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 900));
    await route.continue().catch(() => {});
  });
  await page.goto('/search/?q=a');
  const last = page.locator('.pf-result').last();
  await last.scrollIntoViewIfNeeded();
  await expect(last.locator('.pf-result-link')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const left = await scrollSettled(page);
  expect(left).toBeGreaterThan(0);
  await followInPlace(page, `.pf-result-link[href="${await last.locator('.pf-result-link').getAttribute('href')}"]`);
  await expect(page.locator('article h1')).toBeAttached();
  await page.goBack();
  await expect(page.locator('.pf-result').last().locator('.pf-result-link')).toBeVisible();
  // The article's own load event comes after Back, once its scripts are in.
  await page.waitForTimeout(1500);
  await expect(page.locator('.pf-result').last().locator('.pf-result-link')).toBeVisible();
  await expectScroll(page, left);
});

test('a query changed just before a reload does not keep the height of the old results', async ({ page }) => {
  await page.goto('/search/?q=a');
  const section = page.locator('#article-search');
  await expect(page.locator('.pf-result')).toHaveCount(publishedPosts().length);
  await expect(page.locator('.pf-result-link').first()).toBeVisible();
  const field = page.locator('pagefind-input input');
  // Reload in the same task, before Pagefind has searched for the new words.
  await Promise.all([
    page.waitForEvent('load'),
    field.evaluate((input: HTMLInputElement) => {
      input.value = 'cryptocurrency';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      location.reload();
    }),
  ]);
  await expect(field).toHaveValue('cryptocurrency');
  await expect(page.locator('.pf-result-link').first()).toBeVisible();
  const height = await section.evaluate((element) => {
    const current = element.getBoundingClientRect().height;
    element.style.minHeight = '';
    return { current, natural: element.getBoundingClientRect().height };
  });
  expect(height.current).toBeCloseTo(height.natural, 0);
});

test('a tag page shows its own tag first on every article', async ({ page }) => {
  // The tag furthest down an article's own list is the one a limit would hide.
  const tag = publishedPosts().map(({ tags }) => tags).sort((first, second) => second.length - first.length)[0]!.at(-1)!;
  await page.goto(`/tags/${tag}/`);
  for (const row of await page.locator('.post-row').all()) {
    const first = row.locator('.tag-link').first();
    await expect(first).toHaveText(tag);
    await expect(first).toHaveAttribute('aria-current', 'page');
    await expect(row.locator('.tag-link[aria-current]')).toHaveCount(1);
  }
});

test('phones set an article row across the full width, with only the title beside the photograph', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/blog/');
  for (const row of (await page.locator('.post-row:has(.note-photo)').all()).slice(0, 4)) {
    const [whole, photo, title, meta] = await Promise.all(
      [row, row.locator('.note-photo'), row.locator('.post-row-title'), row.locator('[data-post-meta]')].map(async (part) => (await part.boundingBox())!),
    );
    expect(title!.x).toBeGreaterThan(photo!.x + photo!.width);
    expect(title!.y).toBeLessThan(photo!.y + photo!.height);
    expect(meta!.y).toBeGreaterThanOrEqual(photo!.y + photo!.height);
    expect(Math.abs(meta!.x - whole!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(meta!.width - whole!.width)).toBeLessThanOrEqual(1);
  }
});

test('an article begins well inside the first phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  for (const { path } of publishedPosts().slice(0, 4)) {
    await page.goto(path);
    expect((await page.locator('.article-prose').boundingBox())!.y, path).toBeLessThan(540);
  }
});

test('only the note being followed travels, with one copy of its title', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Reads the view transition through its pseudo-elements');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const watch = () => page.evaluate(() => {
    const state = window as Window & { groups?: string[] };
    state.groups = undefined;
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = ((update: () => void) => {
      const transition = start(update);
      void transition.ready.then(() => {
        const pseudos = document.getAnimations().map((animation) => (animation.effect as KeyframeEffect).pseudoElement ?? '');
        state.groups = [...new Set(pseudos.filter((name) => /^::view-transition-group\(note/.test(name)))].sort();
      });
      return transition;
    }) as typeof document.startViewTransition;
  });
  const groups = () => page.evaluate(() => (window as Window & { groups?: string[] }).groups);
  const both = ['::view-transition-group(note)', '::view-transition-group(note-title)'];

  await page.goto('/blog/');
  await watch();
  await page.locator('.post-row-title a').first().click();
  await expect.poll(groups).toEqual(both);
  await expect(page.locator('html')).not.toHaveAttribute('data-astro-transition', /.*/);

  // Leaving for a page that has nothing to do with the note carries nothing along.
  await page.goto('/blog/');
  await watch();
  await page.locator('[data-site-header]').getByRole('link', { name: 'About', exact: true }).click();
  await expect.poll(groups).toEqual([]);
});

test('the home page offers a few topics and the way to all of them', async ({ page }) => {
  await page.goto('/');
  const section = page.getByRole('region', { name: 'Browse by topic' });
  const counts = tagCounts();
  await expect(section.locator('.tag-link')).toHaveCount(Math.min(counts.size, 8));
  await expect(section.getByRole('link', { name: `All ${counts.size} tags` })).toHaveAttribute('href', '/tags/');
});

test('the feed strip copies the address, or selects the same one when the clipboard refuses', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as Window & { copied?: string; refuse?: boolean };
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value: string) => { if (state.refuse) throw new DOMException('Denied', 'NotAllowedError'); state.copied = value; } },
    });
  });
  await page.goto('/');
  const section = page.getByRole('region', { name: 'RSS feed' });
  const copy = section.getByRole('button', { name: /feed address$/ });
  await copy.click();
  await expect(copy).toContainText('Copied');
  await expect(section.getByRole('status')).toHaveText('Feed address copied.');
  const copied = await page.evaluate(() => (window as Window & { copied?: string }).copied);
  expect(copied).toBe('https://blog.nirmalkatariya.com/rss.xml');
  await page.evaluate(() => { (window as Window & { refuse?: boolean }).refuse = true; });
  await copy.click();
  await expect(copy).toContainText('Selected');
  expect(await page.evaluate(() => getSelection()?.toString())).toBe(copied);
});

test('a note keeps its colour from the shelf to its article', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    const colors = await page.locator('.shelf-note').evaluateAll((notes) => notes.map((note) => [note.getAttribute('href')!, getComputedStyle(note, '::before').backgroundColor] as const));
    for (const [index, [href, color]] of colors.entries()) {
      // Neighbours never share a colour, so two books always read as two.
      if (index > 0) expect(color, href).not.toBe(colors[index - 1]![1]);
      await page.goto(href);
      const cover = await page.locator('.note-cover').evaluate((node) => ({ spine: getComputedStyle(node, '::before').backgroundColor, ground: getComputedStyle(node).backgroundColor }));
      expect(cover.spine, href).toBe(color);
      // Behind the title the colour is only a tint.
      expect(cover.ground, href).not.toBe(color);
    }
  }
});

test('the article cover meets the header and both screen edges', async ({ page }) => {
  await page.goto('/blog/guide-to-computer-storage/');
  const [header, cover] = [await page.locator('[data-site-header]').boundingBox(), await page.locator('.note-cover').boundingBox()];
  expect(Math.abs(cover!.y - (header!.y + header!.height))).toBeLessThanOrEqual(1);
  // The ground reaches the edges through the copies on each side, without widening the page.
  const reach = await page.locator('.note-cover').evaluate((node) => ({
    gap: node.getBoundingClientRect().left,
    copies: getComputedStyle(node).boxShadow.match(/-?[\d.]+px 0px 0px 0px/g)?.map((shadow) => Math.abs(parseFloat(shadow))) ?? [],
  }));
  expect(reach.copies).toHaveLength(2);
  for (const copy of reach.copies) expect(copy).toBeGreaterThanOrEqual(reach.gap - 1);
});

test('the search page offers topics until there is a query', async ({ page }) => {
  await page.goto('/search/');
  const topics = page.getByRole('region', { name: 'Or pick a topic' });
  const field = page.locator('pagefind-input input');
  await expect(topics).toBeVisible();
  await field.fill('WSL');
  await expect(topics).toBeHidden();
  await field.fill('');
  await expect(topics).toBeVisible();
});

test('the tag index names each tag once, with how many articles carry it', async ({ page }) => {
  await page.goto('/tags/');
  const tags = page.locator('.tag-index .tag-link');
  const expected = [...tagCounts()].map(([tag, count]) => `${tag} ${count} ${count === 1 ? 'article' : 'articles'}`);
  const names = await tags.evaluateAll((links) => links.map((link) => [...link.querySelectorAll(':scope > span')].map((part) => part.textContent!.trim()).join(' ')));
  expect(names.sort()).toEqual(expected.sort());
  // A compact index: the article titles stay on each tag's own page.
  await expect(page.locator('main a[href^="/blog/"]')).toHaveCount(0);
});

test('the nav shows no shortcut key-cap with a mouse or touch', async ({ browser }) => {
  for (const hasTouch of [false, true]) {
    const context = await browser.newContext({ viewport: { width: 1024, height: 800 }, hasTouch });
    const page = await context.newPage();
    await page.goto('/blog/');
    await expect(page.locator('[data-site-header] kbd, [data-site-header] [data-mod-key]')).toHaveCount(0);
    await expect(page.locator('[data-site-header] [data-search-link]')).not.toContainText(/Ctrl|⌘/);
    await context.close();
  }
});

test('the header brand is the portfolio-style "~/notes" path, and a mauve chevron links home on phones', async ({ page }) => {
  await page.goto('/tags/');
  const header = page.locator('[data-site-header]');
  if ((page.viewportSize()?.width ?? 0) >= 640) {
    const brand = header.getByRole('link', { name: 'Nirmal’s Notes, home', exact: true });
    await expect(brand).toBeVisible();
    await expect(brand).toHaveText('~/notes');
    await expect(brand.locator('.text-primary')).toHaveText('~/');
    expect(await brand.evaluate((node) => getComputedStyle(node).fontFamily)).toContain('JetBrains Mono');
  } else {
    const home = header.getByRole('link', { name: 'Home', exact: true });
    await expect(home).toBeVisible();
    await expect(home.locator('svg.lucide-chevron-right')).toHaveCount(1);
  }
});

test('the 404 page shows the shared terminal window and recovery links', async ({ page }) => {
  await page.goto('/404.html');
  await expect(page.getByRole('heading', { level: 1, name: 'Path not found.' })).toBeVisible();
  const terminal = page.locator('.terminal-window');
  await expect(terminal.locator('.terminal-title')).toHaveText('nirmal@Tiger: ~/notes');
  // At its own address there is no missing path to name. review-p1.spec.ts covers real ones.
  await expect(terminal).toContainText('cd: no such file or directory: the page you asked for');
  await expect(terminal.locator('.terminal-status-end')).toHaveText('exit 1');
  const recovery = page.getByRole('navigation', { name: 'Recovery links' });
  for (const name of ['Home', 'Blog', 'Search']) await expect(recovery.getByRole('link', { name, exact: true })).toBeVisible();
});

test('outline buttons draw their hairline border', async ({ page }) => {
  // No current page shows an outline button (pagination appears past ten posts), so probe the variant's real classes.
  await page.goto('/blog/');
  const colors = await page.evaluate((className) => {
    const probe = document.createElement('a');
    probe.className = className;
    probe.textContent = 'Probe';
    const reference = document.createElement('div');
    reference.style.color = 'var(--border)';
    document.querySelector('main')!.append(probe, reference);
    const result = { button: getComputedStyle(probe).borderTopColor, border: getComputedStyle(reference).color };
    probe.remove();
    reference.remove();
    return result;
  }, buttonVariants({ variant: 'outline' }));
  expect(colors.button).not.toBe('rgba(0, 0, 0, 0)');
  expect(colors.button).toBe(colors.border);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`focus rings reach 3:1 contrast against the page in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/blog/');
    const link = page.locator('[data-site-header]').getByRole('link', { name: 'Tags', exact: true });
    await link.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    const shadow = await page.evaluate(() => getComputedStyle(document.activeElement!).boxShadow);
    // The ring's colour, whichever way the browser writes it.
    const ring = shadow.match(/([a-z]+\([^)]*\)) 0px 0px 0px 3px/)?.[1];
    expect(ring, shadow).toBeDefined();
    const contrast = await page.evaluate((ring) => {
      const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      const background = getComputedStyle(document.body).backgroundColor;
      const luminance = (color: string) => {
        // Over the page's colour, so a translucent ring counts as it looks.
        for (const layer of [background, color]) {
          context.fillStyle = layer;
          context.fillRect(0, 0, 1, 1);
        }
        const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((value) => {
          const channel = value / 255;
          return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const [first, second] = [luminance(ring), luminance(background)];
      return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
    }, ring!);
    expect(contrast).toBeGreaterThanOrEqual(3);
  });
}

test('enlarged text wraps instead of overflowing, on phones and desktops alike', async ({ page }) => {
  for (const route of ['/', '/blog/', '/tags/', '/tags/guides-and-tutorials/', '/about/', '/blog/windows-subsystem-for-linux-wsl/', '/404.html']) {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(route);
    // Approximates a 200% browser text size.
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    for (const width of [320, 375, 640, 768, 960, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      const { documentWidth, viewportWidth, cover } = await page.evaluate(() => ({
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: document.documentElement.clientWidth,
        cover: document.querySelector('.shelf > li:first-child')?.getBoundingClientRect().width,
      }));
      expect(documentWidth, `${route} at ${width}px with 200% text`).toBeLessThanOrEqual(viewportWidth);
      // The open book keeps room for its title rather than giving way to the spines.
      if (cover !== undefined) expect(cover, `open book at ${width}px with 200% text`).toBeGreaterThanOrEqual(Math.min(width - 80, 400));
    }
  }
});

test('contents links land headings just below the header, offset once', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1024);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  await page.locator('nav[data-table-of-contents]').getByRole('link', { name: 'WSL 1 vs WSL 2' }).click();
  await expect(page).toHaveURL(/#wsl-1-vs-wsl-2$/);
  await expect.poll(async () => {
    const { headerBottom, headingTop } = await page.evaluate(() => ({
      headerBottom: document.querySelector('[data-site-header]')!.getBoundingClientRect().bottom,
      headingTop: document.querySelector('#wsl-1-vs-wsl-2')!.getBoundingClientRect().top,
    }));
    return headingTop - headerBottom;
  }).toBeGreaterThanOrEqual(8);
  const gap = await page.evaluate(() => document.querySelector('#wsl-1-vs-wsl-2')!.getBoundingClientRect().top - document.querySelector('[data-site-header]')!.getBoundingClientRect().bottom);
  expect(gap).toBeLessThanOrEqual(32);
});

test('article notes, prose and footer share one left edge', async ({ page }) => {
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  const edges = await page.evaluate(() =>
    ['[data-slot="alert"]', '.article-prose', 'nav[aria-label="Article navigation"]'].map(
      (selector) => Math.round(document.querySelector(selector)!.getBoundingClientRect().left),
    ),
  );
  expect(new Set(edges).size, `left edges ${edges.join(', ')}`).toBe(1);
});

test('older and newer articles sit side by side in their own colours', async ({ page }) => {
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  const band = page.getByRole('navigation', { name: 'Article navigation' });
  const older = band.getByRole('link', { name: /^Older/ });
  const newer = band.getByRole('link', { name: /^Newer/ });
  await expect(older).toBeVisible();
  await expect(newer).toBeVisible();
  const ground = (link: typeof older) => link.evaluate((node) => getComputedStyle(node).backgroundColor);
  expect(await ground(older)).not.toBe(await ground(newer));
  if ((page.viewportSize()?.width ?? 0) >= 640) {
    const [olderBox, newerBox] = [await older.boundingBox(), await newer.boundingBox()];
    expect(newerBox!.x).toBeGreaterThan(olderBox!.x);
    expect(Math.abs(newerBox!.y - olderBox!.y)).toBeLessThan(2);
  }
});

test('blog lists are one continuous ruled list, and a whole row opens its article', async ({ page }) => {
  // Rows slide in on load; measure them at rest.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const shared = [...tagCounts()].find(([, count]) => count > 1);
  for (const route of ['/blog/', ...(shared ? [`/tags/${shared[0]}/`] : [])]) {
    await page.goto(route);
    const rows = page.locator('.post-list > .post-row');
    expect(await rows.count(), route).toBeGreaterThan(1);
    // Rows touch: each starts where the previous ends, so rules are never doubled.
    const [first, second] = [await rows.nth(0).boundingBox(), await rows.nth(1).boundingBox()];
    expect(Math.abs(second!.y - (first!.y + first!.height)), route).toBeLessThan(1);
    await expect(rows.first().locator('[data-post-meta]')).toHaveText(/^[A-Z][a-z]+ \d{1,2}, \d{4} · \d+ min/);
  }
  // Tags sit above the row's link, so they still go to their own page.
  await page.goto('/blog/');
  await page.locator('.post-row').first().locator('.tag-link').first().click();
  await expect(page).toHaveURL(/\/tags\/[^/]+\/$/);
  await page.goto('/blog/');
  const photo = (await page.locator('.post-row .note-photo').first().boundingBox())!;
  await page.mouse.click(photo.x + photo.width / 2, photo.y + photo.height / 2);
  await expect(page).toHaveURL(/\/blog\/[^/]+\/$/);
});

test('a row without a photograph leads with its spine and leaves no gap', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/blog/');
  const row = page.locator('.post-row').first();
  // Every current post has a photograph, so drop one, as a post without `heroImage` renders.
  await row.locator('.note-photo').evaluateAll((photos) => photos.forEach((photo) => photo.remove()));
  const [rowBox, titleBox, metaBox] = [await row.boundingBox(), await row.locator('.post-row-title').boundingBox(), await row.locator('[data-post-meta]').boundingBox()];
  expect(titleBox!.x - rowBox!.x).toBeLessThanOrEqual(48);
  expect(metaBox!.x).toBe(titleBox!.x);
  expect(rowBox!.x + rowBox!.width - (metaBox!.x + metaBox!.width)).toBeLessThanOrEqual(1);
  const spine = await row.evaluate((node) => ({ width: getComputedStyle(node, '::before').width, color: getComputedStyle(node, '::before').backgroundColor }));
  expect(spine.width).toBe('8px');
  expect(spine.color).not.toBe('rgba(0, 0, 0, 0)');
});

test('a listing\'s "Updated" date never splits across lines', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  // One of the updated article's own tags, as the blog's first page moves on.
  await page.goto('/tags/oneplus/');
  const updated = page.locator('.post-row [data-updated]').first();
  await expect(updated).toBeVisible();
  // Every fragment (the text and its <time>) sits on the same line.
  const tops = await updated.evaluate((node) => [...new Set([...node.getClientRects()].map((rect) => Math.round(rect.top)))]);
  expect(tops).toHaveLength(1);
});

test('article headers use the same meta line as the listings', async ({ page }) => {
  await page.goto('/blog/features-that-are-nice-to-have-e1-mobile-madness/');
  const meta = page.locator('article header [data-post-meta]');
  await expect(meta).toHaveText(/^May 15, 2020 · \d+ min read · Updated February 11, 2022$/);
  const text = await meta.textContent();
  await page.goto('/tags/oneplus/');
  await expect(page.locator('.post-row', { hasText: 'E1 Mobile Madness' }).locator('[data-post-meta]')).toHaveText(text!.trim().replace(/\s+/g, ' '));
});

test('search results are ruled rows led by the spine of their note', async ({ page }) => {
  await page.goto('/search/?q=WSL');
  const card = page.locator('pagefind-results .pf-result-card').filter({ hasText: 'Windows Subsystem for Linux' }).first();
  await expect(card).toBeVisible();
  const styles = await card.evaluate((node) => {
    const style = getComputedStyle(node);
    return { background: style.backgroundColor, bottom: style.borderBottomWidth, top: style.borderTopWidth, shadow: style.boxShadow };
  });
  expect(styles).toEqual({ background: 'rgba(0, 0, 0, 0)', bottom: '1px', top: '0px', shadow: 'none' });
  const spine = await card.evaluate((node) => getComputedStyle(node, '::before').backgroundColor);
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  expect(await page.locator('.note-cover').evaluate((node) => getComputedStyle(node, '::before').backgroundColor)).toBe(spine);
});

test('core routes have no browser console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  for (const route of coreRoutes) await page.goto(route);
  expect(errors).toEqual([]);
});

test('the site is set in Instrument Sans like nirmalkatariya.com', async ({ page }) => {
  await page.goto('/');
  const fonts = await page.evaluate(() => ({
    body: getComputedStyle(document.body).fontFamily,
    heading: getComputedStyle(document.querySelector('h1')!).fontFamily,
  }));
  expect(fonts.body).toContain('Instrument Sans');
  expect(fonts.heading).toContain('Instrument Sans');
  await expect.poll(() => page.evaluate(() => document.fonts.check('500 1rem "Instrument Sans Variable"'))).toBe(true);
});
