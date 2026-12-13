import { expect, test, type Locator, type Page } from '@playwright/test';

// The shared header, footer and icon conventions of nirmalkatariya.com and its sister sites.
// Headless Chromium hides scrollbars by default; keeping them shows the classic 15px scrollbar that
// desktop Chrome has on Linux and Windows, which is where a 320px window leaves only 305px.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

const isMobileProject = () => test.info().project.name.startsWith('mobile');

async function visibleHeaderControls(page: Page) {
  return page.locator('[data-site-header] nav').locator('a, button').evaluateAll((nodes) =>
    nodes
      .filter((node) => (node as HTMLElement).offsetParent !== null && getComputedStyle(node).visibility !== 'hidden')
      .map((node) => {
        const box = node.getBoundingClientRect();
        return {
          // The key-cap hint is aria-hidden, so it is left out of the name, as assistive tech does.
          name: node.getAttribute('aria-label') ?? node.textContent?.replace(/Ctrl K|⌘K/, '').replace(/\s+/g, ' ').trim() ?? '',
          left: box.left,
          right: box.right,
          width: box.width,
          height: box.height,
          centerY: Math.round(box.top + box.height / 2),
        };
      }),
  );
}

async function box(locator: Locator) {
  const result = await locator.boundingBox();
  expect(result).not.toBeNull();
  return result!;
}

// Resolves any CSS colour (including oklab color-mix results) to sRGB through a canvas.
async function contrastAgainstPage(locator: Locator) {
  return locator.evaluate((node) => {
    const toRgb = (color: string) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d')!;
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
    };
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((value) => {
        const channel = value / 255;
        return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [a, b] = [luminance(toRgb(getComputedStyle(node).color)), luminance(toRgb(getComputedStyle(document.body).backgroundColor))];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
}

test('the phone header stays on one row of 44px targets at 320px, even beside a classic scrollbar', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  for (const route of ['/', '/blog/', '/tags/', '/about/', '/search/', '/blog/windows-subsystem-for-linux-wsl/', '/404.html']) {
    await page.goto(route);
    const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
    if (test.info().project.name === 'chromium') expect(clientWidth, 'desktop Chromium shows a classic scrollbar').toBe(305);

    const controls = await visibleHeaderControls(page);
    expect(controls.map(({ name }) => name), route).toEqual(['Home', 'Blog', 'Tags', 'About', 'Search articles', expect.stringMatching(/theme$/)]);
    expect(new Set(controls.map(({ centerY }) => centerY)).size, `${route} header controls share one row`).toBe(1);
    for (const control of controls) {
      expect(control.width, `${route} ${control.name} width`).toBeGreaterThanOrEqual(44);
      expect(control.height, `${route} ${control.name} height`).toBeGreaterThanOrEqual(44);
      expect(control.left, `${route} ${control.name} starts on screen`).toBeGreaterThanOrEqual(0);
      expect(control.right, `${route} ${control.name} ends on screen`).toBeLessThanOrEqual(clientWidth);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth), route).toBeLessThanOrEqual(clientWidth);
  }
});

test('phones link home with a mauve 18px chevron on every route, and search and theme use 18px icons', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const route of ['/', '/blog/windows-subsystem-for-linux-wsl/', '/tags/']) {
    await page.goto(route);
    const header = page.locator('[data-site-header]');
    const home = header.getByRole('link', { name: 'Home', exact: true });
    await expect(home, route).toBeVisible();
    await expect(home).toHaveAttribute('href', '/');
    const chevron = home.locator('svg.lucide-chevron-right');
    expect(await box(chevron)).toMatchObject({ width: 18, height: 18 });
    // Mauve: the same colour as the desktop wordmark's "~/".
    const [iconColour, mauve] = await chevron.evaluate((icon) => [getComputedStyle(icon).color, getComputedStyle(document.querySelector('.site-brand .text-primary')!).color]);
    expect(iconColour, `${route} chevron is mauve`).toBe(mauve);

    const search = header.getByRole('link', { name: 'Search articles' });
    expect(await box(search.locator('svg.lucide-search'))).toMatchObject({ width: 18, height: 18 });
    const toggle = header.locator('[data-theme-toggle]');
    expect(await box(toggle)).toMatchObject({ width: 44, height: 44 });
    expect(await box(toggle.locator('.theme-icons'))).toMatchObject({ width: 18, height: 18 });
  }

  // The current-page underline sits under the bare search glyph on phones.
  await page.goto('/search/');
  const underline = page.locator('[data-site-header] .site-nav-underline');
  await expect(underline).toHaveCount(1);
  const [line, glyph] = [await box(underline), await box(page.locator('[data-site-header] svg.lucide-search'))];
  expect(Math.abs(line.x - glyph.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(line.width - glyph.width)).toBeLessThanOrEqual(1);
});

test('desktop nav links lead with 15px Lucide outlines, 6px from 12px uppercase labels', async ({ page }) => {
  test.skip(isMobileProject());
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/tags/');
  const header = page.locator('[data-site-header]');

  for (const [name, icon] of [['Blog', 'notebook-pen'], ['Tags', 'tags'], ['About', 'user-round'], ['Search articles', 'search']] as const) {
    const link = header.getByRole('link', { name, exact: true });
    const svg = link.locator(`svg.lucide-${icon}`);
    await expect(svg, name).toBeVisible();
    await expect(svg).toHaveAttribute('stroke', 'currentColor');
    await expect(svg).toHaveAttribute('stroke-width', '2');
    await expect(svg).toHaveAttribute('fill', 'none');
    const label = link.locator('.site-nav-label');
    const [iconBox, labelBox] = [await box(svg), await box(label)];
    expect(iconBox, name).toMatchObject({ width: 15, height: 15 });
    expect(Math.round(labelBox.x - (iconBox.x + iconBox.width)), `${name} icon gap`).toBe(6);
    const styles = await link.evaluate((node) => ({
      link: getComputedStyle(node).color,
      icon: getComputedStyle(node.querySelector('svg')!).color,
      size: getComputedStyle(node).fontSize,
      transform: getComputedStyle(node).textTransform,
    }));
    expect(styles).toEqual({ link: styles.icon, icon: styles.link, size: '12px', transform: 'uppercase' });
  }

  // The current page's underline spans the label alone, not its icon.
  const current = header.getByRole('link', { name: 'Tags', exact: true });
  const [underline, label, icon] = [await box(current.locator('.site-nav-underline')), await box(current.locator('.site-nav-label')), await box(current.locator('svg'))];
  expect(underline.x).toBeCloseTo(label.x, 0);
  expect(underline.width).toBeCloseTo(label.width, 0);
  expect(underline.x).toBeGreaterThan(icon.x + icon.width);

  // GitHub carries only the trailing external arrow, at 14px, as on zsh-web.
  const github = header.getByRole('link', { name: 'GitHub (opens in a new tab)' });
  await expect(github.locator('svg')).toHaveCount(1);
  const arrow = github.locator('svg.lucide-arrow-up-right');
  expect(await box(arrow)).toMatchObject({ width: 14, height: 14 });
  expect((await box(arrow)).x).toBeGreaterThan((await box(github)).x + 20);
  await expect(github).not.toContainText('↗');
});

test('intermediate desktop widths keep one readable row, dropping leading icons while crowded', async ({ page }) => {
  test.skip(isMobileProject());
  for (const [width, iconsShown] of [[640, false], [700, false], [767, false], [768, true], [900, true], [1023, true], [1024, true], [1440, true]] as const) {
    await page.setViewportSize({ width, height: 800 });
    for (const route of ['/', '/tags/', '/search/']) {
      await page.goto(route);
      const controls = await visibleHeaderControls(page);
      const rows = new Set(controls.map(({ centerY }) => centerY));
      expect(rows.size, `${route} at ${width}px stays on one row`).toBe(1);
      const state = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        icons: [...document.querySelectorAll('[data-site-header] .site-nav-icon')].map((icon) => getComputedStyle(icon).display !== 'none'),
        labels: [...document.querySelectorAll('[data-site-header] .site-nav-label')].map((label) => ({
          text: label.textContent?.trim(),
          clipped: label.scrollWidth > label.clientWidth + 1,
          size: getComputedStyle(label).fontSize,
          visible: label.getBoundingClientRect().width > 0,
        })),
      }));
      expect(state.overflow, `${route} at ${width}px`).toBeLessThanOrEqual(0);
      expect(state.icons, `${route} at ${width}px icons`).toEqual(state.icons.map(() => iconsShown));
      for (const label of state.labels) expect(label, `${route} at ${width}px`).toMatchObject({ clipped: false, size: '12px', visible: true });
    }
  }
});

test('touch tablets keep 44px targets in the header, footer and breadcrumb', async ({ browser, browserName }) => {
  test.skip(isMobileProject());
  for (const width of [640, 820]) {
    const context = await browser.newContext({ viewport: { width, height: 1180 }, hasTouch: true, isMobile: browserName === 'chromium' });
    const page = await context.newPage();
    await page.goto('/blog/windows-subsystem-for-linux-wsl/');
    const controls = await visibleHeaderControls(page);
    expect(new Set(controls.map(({ centerY }) => centerY)).size, `header stays on one row at ${width}px`).toBe(1);
    for (const control of controls) {
      expect(control.width, `${control.name} width at ${width}px`).toBeGreaterThanOrEqual(44);
      expect(control.height, `${control.name} height at ${width}px`).toBeGreaterThanOrEqual(44);
    }
    // The current page's underline still spans its label, not the widened target.
    const blog = page.locator('[data-site-header]').getByRole('link', { name: 'Blog', exact: true });
    const [underline, label] = [await box(blog.locator('.site-nav-underline')), await box(blog.locator('.site-nav-label'))];
    expect(underline.width).toBeCloseTo(label.width, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    const toggle = page.locator('[data-theme-toggle]');
    expect(await box(toggle.locator('.theme-icons'))).toMatchObject({ width: 18, height: 18 });
    for (const link of await page.locator('footer a').all()) expect((await box(link)).height).toBeGreaterThanOrEqual(44);
    for (const link of await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link').all()) expect((await box(link)).height).toBeGreaterThanOrEqual(44);
    await context.close();
  }
});

test('the shortcut hint matches the portfolio: a mono key-cap 8px after the label', async ({ page }) => {
  test.skip(isMobileProject());
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/blog/');
  const search = page.locator('[data-site-header] [data-search-link]');
  const hint = search.locator('[data-mod-key]');
  await expect(hint).toHaveText(/^(⌘K|Ctrl K)$/);
  const [label, key] = [await box(search.locator('.site-nav-label')), await box(hint)];
  expect(Math.round(key.x - (label.x + label.width))).toBe(8);
  const styles = await hint.evaluate((node) => ({ font: getComputedStyle(node).fontFamily, size: getComputedStyle(node).fontSize, height: getComputedStyle(node).height, transform: getComputedStyle(node).textTransform }));
  expect(styles.font).toContain('JetBrains Mono');
  expect(styles).toMatchObject({ size: '10px', height: '20px', transform: 'none' });
});

test('UI chrome uses Lucide arrows rather than arrow glyphs', async ({ page }) => {
  for (const route of ['/', '/blog/', '/blog/windows-subsystem-for-linux-wsl/', '/tags/', '/about/', '/search/', '/404.html']) {
    await page.goto(route);
    const glyphs = await page.evaluate(() => {
      const regions = [...document.querySelectorAll('header, footer, main')];
      return regions.flatMap((region) => {
        const clone = region.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('.article-prose, script, template').forEach((node) => node.remove());
        return clone.textContent?.match(/[←→↗↑↖↘↙⟶➜›»]/g) ?? [];
      });
    });
    expect(glyphs, route).toEqual([]);
  }

  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  const band = page.getByRole('navigation', { name: 'Article navigation' });
  for (const [name, icon] of [[/^Older/, 'arrow-left'], [/^Newer/, 'arrow-right']] as const) {
    const link = band.getByRole('link', { name });
    if ((await link.count()) === 0) continue;
    expect(await box(link.locator(`svg.lucide-${icon}`))).toMatchObject({ width: 14, height: 14 });
  }
  const medium = page.getByRole('link', { name: 'Read the original on Medium' });
  if ((await medium.count()) > 0) expect(await box(medium.locator('svg.lucide-arrow-up-right'))).toMatchObject({ width: 14, height: 14 });
  const share = page.getByRole('button', { name: 'Share Article' });
  expect(await box(share.locator('svg.lucide-share-2'))).toMatchObject({ width: 14, height: 14 });

  await page.goto('/404.html');
  await expect(page.getByRole('navigation', { name: 'Recovery links' }).getByRole('link', { name: 'Blog' }).locator('svg.lucide-notebook-pen')).toHaveCount(1);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the footer keeps the shared "$ Back to top" in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/blog/');
    const link = page.getByRole('link', { name: 'Back to top' });
    const styles = await link.evaluate((node) => ({ font: getComputedStyle(node).fontFamily, size: getComputedStyle(node).fontSize }));
    expect(styles.font).toContain('JetBrains Mono');
    expect(styles.size).toBe('14px');
    const dollar = link.locator('span[aria-hidden="true"]', { hasText: '$' });
    await expect(dollar).toHaveText('$');
    expect(await contrastAgainstPage(dollar), 'the green "$" stays legible').toBeGreaterThanOrEqual(4.5);
    expect(await box(link.locator('svg.lucide-arrow-up'))).toMatchObject({ width: 14, height: 14 });
  });
}

test('keyboard focus walks the header in order with the shared mauve ring', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const phone = (page.viewportSize()?.width ?? 0) < 640;
  await page.goto('/tags/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();

  const expected = phone
    ? ['Home', 'Blog', 'Tags', 'About', 'Search articles']
    : ["Nirmal's Notes, home", 'Blog', 'Tags', 'About', 'Search articles', 'GitHub (opens in a new tab)'];
  const ring = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ring').trim());
  expect(ring).not.toBe('');
  for (const name of expected) {
    await page.keyboard.press('Tab');
    const focused = page.locator(':focus');
    const label = await focused.evaluate((node) => node.getAttribute('aria-label') ?? node.textContent?.replace(/\s+/g, ' ').replace(/(Ctrl K|⌘K)/, '').trim());
    expect(label).toBe(name);
    expect(await focused.evaluate((node) => getComputedStyle(node).boxShadow), `${name} shows a focus ring`).not.toBe('none');
  }
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-theme-toggle]')).toBeFocused();
  expect(await page.locator('[data-theme-toggle]').evaluate((node) => getComputedStyle(node).boxShadow)).not.toBe('none');
});
