import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';

// Regressions found in docs/reviews/cross-site-consistency-audit-2026-12-23.md, by its IDs.

const isMobileProject = () => test.info().project.name.startsWith('mobile');
const longArticle = '/blog/guide-to-computer-storage/';

const centreOf = async (locator: Locator) => {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** Clicks a place on the screen. A transition's snapshot takes the click, where element.click() would pass under it. */
const clickAt = (page: Page, { x, y }: { x: number; y: number }) =>
  isMobileProject() ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);

// C-01
for (const pause of [50, 120]) {
  test(`a header link clicked ${pause}ms after a page change is followed`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const nav = page.locator('[data-site-header]');
    const tags = await centreOf(nav.getByRole('link', { name: 'Tags', exact: true }));
    // Counts from the swap, inside the page, so that a slow machine still clicks during the transition.
    const swapped = page.evaluate((wait) => new Promise<void>((resolve) => {
      document.addEventListener('astro:after-swap', () => setTimeout(resolve, wait), { once: true });
    }), pause);
    await clickAt(page, await centreOf(nav.getByRole('link', { name: 'Blog', exact: true })));
    await swapped;
    await clickAt(page, tags);
    await expect(page).toHaveURL(/\/tags\/$/);
    await expect(nav.getByRole('link', { name: 'Tags', exact: true })).toHaveAttribute('aria-current', 'page');
  });
}

for (const pause of [100, 200]) {
  test(`a second press of the theme button after ${pause}ms counts`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
    await page.goto('/about/');
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'latte');
    const place = await centreOf(page.locator('[data-theme-toggle]'));
    await clickAt(page, place);
    await page.waitForTimeout(pause);
    await clickAt(page, place);
    await expect(html).not.toHaveClass(/theme-switching/);
    await expect(html).toHaveAttribute('data-theme', 'latte');
    expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('latte');
  });
}

for (const pause of [150, 250]) {
  test(`the search field clicked ${pause}ms after the theme button takes what is typed`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
    await page.goto('/search/');
    const field = page.locator('pagefind-input input');
    await expect(field).toBeVisible();
    const place = await centreOf(field);
    await clickAt(page, await centreOf(page.locator('[data-theme-toggle]')));
    await page.waitForTimeout(pause);
    await clickAt(page, place);
    await expect(field).toBeFocused();
    await page.keyboard.type('linux');
    await expect(field).toHaveValue('linux');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'mocha');
  });
}

for (const pause of [150, 250]) {
  test(`a click in a filled search field ${pause}ms after the theme button puts the caret there`, async ({ page }) => {
    test.skip(isMobileProject(), 'A tap ends the transition and reaches the field itself, where the browser picks the place');
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
    await page.goto('/search/?q=linux');
    const field = page.locator('pagefind-input input');
    await expect(field).toHaveValue('linux');
    const box = (await field.boundingBox())!;
    const { start, two } = await field.evaluate((input) => {
      const style = getComputedStyle(input);
      const context = document.createElement('canvas').getContext('2d')!;
      context.font = style.font;
      return { start: parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft), two: context.measureText('li').width };
    });
    // Before the first letter or after the second, with the caret at the end before or the whole query selected.
    for (const [offset, expected, selected] of [
      [start - 3, 'xlinux', false],
      [start + two, 'lixnux', false],
      [start - 3, 'xlinux', true],
      [start + two, 'lixnux', true],
    ] as const) {
      await field.fill('linux');
      if (selected) await field.selectText();
      await clickAt(page, await centreOf(page.locator('[data-theme-toggle]')));
      await page.waitForTimeout(pause);
      await clickAt(page, { x: box.x + offset, y: box.y + box.height / 2 });
      await expect(field).toBeFocused();
      await page.keyboard.type('x');
      await expect(field).toHaveValue(expected);
      await expect(page.locator('html')).not.toHaveClass(/theme-switching/);
    }
  });
}

// C-02
test('every link to another site in the page around the articles opens a new tab and says so', async ({ page }) => {
  for (const route of ['/', '/about/', '/blog/', longArticle]) {
    await page.goto(route);
    // The articles are copies of the originals, so the links in their text stay as they were.
    const links = await page.locator('a[href^="http"]').evaluateAll((all) => all
      .filter((link) => !link.closest('.article-prose') && (link as HTMLAnchorElement).origin !== location.origin)
      .map((link) => ({
        name: link.textContent?.trim(),
        newTab: link.getAttribute('target') === '_blank' && Boolean(link.getAttribute('rel')?.includes('noopener')),
        arrow: Boolean(link.querySelector('.external-icon[aria-hidden="true"]')),
        announced: Boolean(link.textContent?.includes('(opens in a new tab)')),
      })));
    expect(links.length, route).toBeGreaterThanOrEqual(3);
    expect(links.filter(({ newTab, arrow, announced }) => !newTab || !arrow || !announced), route).toEqual([]);
  }
});

// B-01
test('moving focus through the header leaves the article where it was', async ({ page }) => {
  await page.goto(longArticle);
  await page.evaluate(() => window.scrollTo({ top: 1500, behavior: 'instant' }));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1500);
  const controls = page.locator('[data-site-header] :is(a, button):visible');
  const count = await controls.count();
  expect(count).toBeGreaterThan(4);
  // Without a preventScroll, focus() scrolls as Tab does, also in WebKit, where Tab passes over links.
  for (let index = count - 1; index >= 0; index -= 1) {
    await controls.nth(index).focus();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await page.evaluate(() => window.scrollY), `control ${index}`).toBe(1500);
  }
  await page.waitForTimeout(300); // A smooth scroll would start late.
  expect(await page.evaluate(() => window.scrollY)).toBe(1500);
});

// B-02
test('the home page holds still on phones when the font arrives late', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium reports layout shifts');
  await page.addInitScript(() => {
    const state = window as Window & { shift?: number };
    state.shift = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & { value: number }>) state.shift! += entry.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  for (const width of [320, 360, 390, 412, 430]) {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/*.woff2', async (route) => {
      await gate;
      await route.continue().catch(() => undefined);
    });
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForTimeout(500); // The text is painted in the fallback first.
    const loaded = () => page.evaluate(() => [...document.fonts].some((font) => font.family.includes('Instrument Sans Variable') && font.status === 'loaded'));
    expect(await loaded(), `${width}px`).toBe(false);
    release();
    await expect.poll(loaded).toBe(true);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as Window & { shift?: number }).shift), `${width}px`).toBeLessThan(0.05);
    await page.unroute('**/*.woff2');
  }
});

test('page titles keep their own line height', async ({ page }) => {
  for (const route of ['/about/', longArticle]) {
    await page.goto(route);
    const { size, line } = await page.locator('h1.page-title').evaluate((title) => {
      const style = getComputedStyle(title);
      return { size: parseFloat(style.fontSize), line: parseFloat(style.lineHeight) };
    });
    expect(line / size, route).toBeCloseTo(1, 2);
  }
});

/** Contrast between two CSS colours, each painted over the page's ground. */
const contrast = (page: Page, first: string, second: string) => page.evaluate((colours) => {
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const luminance = (colour: string) => {
    for (const fill of [getComputedStyle(document.body).backgroundColor, colour]) {
      context.fillStyle = fill;
      context.fillRect(0, 0, 1, 1);
    }
    const [red, green, blue] = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3)
      .map((value) => value / 255)
      .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
  };
  const [light, dark] = colours.map(luminance).sort((a, b) => b - a);
  return (light! + 0.05) / (dark! + 0.05);
}, [first, second]);

for (const theme of ['light', 'dark'] as const) {
  // B-03
  test(`the search field's focus ring stands out in the ${theme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.goto('/search/');
    const field = page.locator('pagefind-input input');
    await field.focus();
    await expect(field).toBeFocused();
    const edge = () => field.evaluate((input) => getComputedStyle(input).borderTopColor);
    await expect.poll(async () => contrast(page, await edge(), 'transparent')).toBeGreaterThan(4.5);
    const ring = await field.evaluate((input) => getComputedStyle(input).boxShadow.match(/^(?:\w+\([^)]*\)|#\w+)/)?.[0] ?? '');
    expect(await contrast(page, ring, 'transparent')).toBeGreaterThan(4.5);
  });

  // B-04
  test(`the main button's label stays readable under the pointer in the ${theme} theme`, async ({ page }) => {
    test.skip(isMobileProject(), 'Touch screens have no pointer to hover with');
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.goto('/404.html');
    const button = page.locator('main a.bg-primary').first();
    const colours = () => button.evaluate((link) => {
      const style = getComputedStyle(link);
      return [style.color, style.backgroundColor] as const;
    });
    const resting = await colours();
    const before = await contrast(page, ...resting);
    await button.hover();
    await expect.poll(async () => (await colours())[1]).not.toBe(resting[1]);
    expect(await contrast(page, ...await colours())).toBeGreaterThan(before);
  });
}

// B-05
test('a page fetched on hover is not fetched again by the click', async ({ page }) => {
  test.skip(test.info().project.name !== 'chromium', 'Needs a pointer, and reads what came over the network');
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const session = await page.context().newCDPSession(page);
  await session.send('Network.enable');
  const arrived: boolean[] = [];
  session.on('Network.responseReceived', ({ response }) => {
    if (new URL(response.url).pathname === '/about/') arrived.push(Boolean(response.fromDiskCache || response.fromPrefetchCache));
  });
  const about = page.locator('[data-site-header]').getByRole('link', { name: 'About', exact: true });
  const fetched = page.waitForResponse('**/about/');
  await about.hover();
  await (await fetched).finished();
  await about.click();
  await expect(page).toHaveURL(/\/about\/$/);
  expect(arrived.filter((cached) => !cached)).toHaveLength(1);
});

// B-06
test('the social card has a new address whenever the picture changes', async ({ page, request }) => {
  test.skip(test.info().project.name !== 'chromium', 'Build output is browser-independent');
  const picture = readFileSync('public/og-default.png');
  const version = createHash('sha256').update(picture).digest('hex').slice(0, 10);
  await page.goto('/');
  for (const name of ['meta[property="og:image"]', 'meta[property="og:image:secure_url"]', 'meta[name="twitter:image"]']) {
    await expect(page.locator(name)).toHaveAttribute('content', `https://blog.nirmalkatariya.com/og-default.png?v=${version}`);
  }
  await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
  await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630');
  await expect(page.locator('meta[property="og:image:type"]')).toHaveAttribute('content', 'image/png');
  expect(await (await request.get(`/og-default.png?v=${version}`)).body()).toEqual(picture);
});

// Chrome on Android places sticky elements higher by the address bar's height while a view transition runs.
// No browser here has such a bar, so the page is told of one and a style makes the same shift.
for (const path of ['/', longArticle]) {
  test(`the header stays in place while the theme changes under a phone's address bar on ${path}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
    await page.setViewportSize({ width: 412, height: 800 });
    await page.goto(path);
    test.skip(!(await page.evaluate(() => 'startViewTransition' in document)), 'Needs view transitions');
    await page.addStyleTag({ content: `
      html.theme-switching .site-header { top: -56px; }
      html.theme-switching .toc-disclosure { top: calc(var(--site-header-height) - 57px); }
    ` });
    await page.evaluate(() => {
      Object.defineProperty(window, 'innerHeight', { value: 744 });
      scrollTo({ top: 900, behavior: 'instant' });
    });
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(900);
    const toggle = await centreOf(page.locator('[data-theme-toggle]'));

    for (const theme of ['mocha', 'latte']) {
      const places = page.evaluate(() => new Promise<{ during: string[]; after: string[] }>((resolve) => {
        const bars = [...document.querySelectorAll('.site-header, .toc-disclosure')];
        const place = () => [scrollY, ...bars.map((bar) => Math.round(bar.getBoundingClientRect().top))].join();
        const during = new Set([place()]);
        let started = false;
        const frame = () => {
          const switching = document.documentElement.classList.contains('theme-switching');
          if (started && !switching) return resolve({ during: [...during], after: [place()] });
          started ||= switching;
          during.add(place());
          requestAnimationFrame(frame);
        };
        frame();
      }));
      await clickAt(page, toggle);
      const { during, after } = await places;
      expect(during).toHaveLength(1);
      expect(after).toEqual(during);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    }

    // Once the reveal is over, the header is sticky again.
    await expect(page.locator('[data-site-header]')).toHaveCSS('position', 'sticky');
    await page.evaluate(() => scrollTo({ top: 1000, behavior: 'instant' }));
    await expect.poll(async () => (await page.locator('[data-site-header]').boundingBox())!.y).toBe(0);
  });
}

test('scrolling while the theme changes under an address bar leaves the header in place', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
  await page.goto(longArticle);
  await page.evaluate(() => {
    const height = innerHeight - 56;
    Object.defineProperty(window, 'innerHeight', { value: height });
    scrollTo({ top: 900, behavior: 'instant' });
  });
  await clickAt(page, await centreOf(page.locator('[data-theme-toggle]')));
  await page.evaluate(() => scrollTo({ top: 1000, behavior: 'instant' }));
  await expect(page.locator('html')).not.toHaveClass(/theme-switching/);
  await expect.poll(async () => (await page.locator('[data-site-header]').boundingBox())!.y).toBe(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'mocha');
});
