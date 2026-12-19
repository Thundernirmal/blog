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
          name: node.getAttribute('aria-label') ?? node.textContent?.replace(/\s+/g, ' ').trim() ?? '',
          left: box.left,
          right: box.right,
          width: box.width,
          height: box.height,
          centerY: Math.round(box.top + box.height / 2),
        };
      }),
  );
}

// The rendered box of a nav label's words alone, without its icon.
async function wordsBox(label: Locator) {
  return label.evaluate((node) => {
    const text = [...node.childNodes].find((child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim())
      ?? [...node.querySelectorAll('span:not([data-nav-underline])')].find((child) => child.textContent?.trim())?.firstChild;
    const range = document.createRange();
    range.selectNodeContents(text!);
    const { x, width } = range.getBoundingClientRect();
    return { x, width, right: x + width };
  });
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

test('enlarged root text wraps the header onto at most two compact rows of 44px targets', async ({ page }) => {
  const sizes = isMobileProject() ? [[320, 800]] : [[320, 800], [640, 800], [1280, 800]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const fontSize of ['150%', '200%']) {
      await page.goto('/blog/windows-subsystem-for-linux-wsl/');
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), fontSize);
      const at = `${width}px at ${fontSize}`;
      const header = page.locator('[data-site-header]');
      // Targets are sized in px: only the words grow, so every target stays 44px tall, never rem-inflated.
      await expect.poll(async () => (await box(header)).height, at).toBeLessThanOrEqual(2 * 44 + 1);
      const controls = await visibleHeaderControls(page);
      const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
      expect(new Set(controls.map(({ centerY }) => centerY)).size, `${at} rows`).toBeLessThanOrEqual(2);
      for (const control of controls) {
        expect(control.height, `${at} ${control.name} height`).toBeGreaterThanOrEqual(width < 640 ? 44 : 36);
        expect(control.height, `${at} ${control.name} height`).toBeLessThanOrEqual(44);
        if (width < 640) expect(control.width, `${at} ${control.name} width`).toBeGreaterThanOrEqual(44);
        expect(control.right, `${at} ${control.name} ends on screen`).toBeLessThanOrEqual(clientWidth);
      }
      // Laid out side by side: no two controls overlap, so no label is squeezed into its neighbour.
      for (const [index, a] of controls.entries()) {
        for (const b of controls.slice(index + 1)) {
          if (a.centerY === b.centerY) expect(a.right <= b.left + 0.5 || b.right <= a.left + 0.5, `${at} ${a.name} / ${b.name}`).toBe(true);
        }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth), at).toBeLessThanOrEqual(clientWidth);

      // Still sticky, and an anchor lands below the taller header.
      const anchor = page.locator('article h2[id]').nth(1);
      await anchor.evaluate((node) => (location.hash = node.id));
      await scrollSettled(page);
      const [headerBox, anchorBox] = [await box(header), await box(anchor)];
      expect(headerBox.y, at).toBeCloseTo(0, 0);
      expect(anchorBox.y, `${at} anchor clears the header`).toBeGreaterThanOrEqual(headerBox.y + headerBox.height);
    }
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

    // Search and the theme toggle match: an 18px glyph centred in a 44px target, on one centre line.
    const search = header.getByRole('link', { name: 'Search articles' });
    const toggle = header.locator('[data-theme-toggle]');
    const [searchBox, glyph, toggleBox, moon] = [await box(search), await box(search.locator('svg.lucide-search')), await box(toggle), await box(toggle.locator('.theme-icons'))];
    expect(searchBox).toMatchObject({ width: 44, height: 44 });
    expect(toggleBox).toMatchObject({ width: 44, height: 44 });
    expect(glyph).toMatchObject({ width: 18, height: 18 });
    expect(moon).toMatchObject({ width: 18, height: 18 });
    expect(glyph.x + 9).toBeCloseTo(searchBox.x + 22, 0);
    expect(glyph.y + 9).toBeCloseTo(searchBox.y + 22, 0);
    expect(glyph.y + 9).toBeCloseTo(moon.y + 9, 0);
    expect(await search.locator('.site-nav-search-label').evaluate((node) => node.getBoundingClientRect().width)).toBeLessThanOrEqual(1);
  }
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
    const [iconBox, words] = [await box(svg), await wordsBox(link.locator('.site-nav-label, .site-nav-search-label'))];
    expect(iconBox, name).toMatchObject({ width: 15, height: 15 });
    expect(Math.round(words.x - (iconBox.x + iconBox.width)), `${name} icon gap`).toBe(6);
    const styles = await link.evaluate((node) => ({
      link: getComputedStyle(node).color,
      icon: getComputedStyle(node.querySelector('svg')!).color,
      size: getComputedStyle(node).fontSize,
      transform: getComputedStyle(node).textTransform,
    }));
    expect(styles).toEqual({ link: styles.icon, icon: styles.link, size: '12px', transform: 'uppercase' });
  }

  // The current page's underline runs from the icon, across the gap, to the end of the label.
  const current = header.getByRole('link', { name: 'Tags', exact: true });
  const [underline, icon, words] = [await box(current.locator('.site-nav-underline')), await box(current.locator('svg')), await wordsBox(current.locator('.site-nav-label'))];
  expect(underline.x).toBeCloseTo(icon.x, 0);
  expect(underline.x + underline.width).toBeCloseTo(words.right, 0);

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
      expect(state.icons, `${route} at ${width}px icons`).toEqual([iconsShown, iconsShown, iconsShown]);
      // Search keeps its icon and label at every desktop width, with no key-cap beside them.
      await expect(page.locator('[data-site-header] [data-search-link] svg.lucide-search')).toBeVisible();
      await expect(page.locator('[data-site-header] [data-search-link] .site-nav-search-label')).toBeVisible();
      await expect(page.locator('[data-site-header] kbd, [data-site-header] .kbd')).toHaveCount(0);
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
    // The current page's underline still spans the visible icon and label, not the widened target.
    const blog = page.locator('[data-site-header]').getByRole('link', { name: 'Blog', exact: true });
    const [underline, label, target] = [await box(blog.locator('.site-nav-underline')), await box(blog.locator('.site-nav-label')), await box(blog)];
    expect(underline.x).toBeCloseTo(label.x, 0);
    expect(underline.width).toBeCloseTo(label.width, 0);
    expect(underline.width).toBeLessThanOrEqual(target.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    const toggle = page.locator('[data-theme-toggle]');
    expect(await box(toggle.locator('.theme-icons'))).toMatchObject({ width: 18, height: 18 });
    for (const link of await page.locator('footer a').all()) expect((await box(link)).height).toBeGreaterThanOrEqual(44);
    for (const link of await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link').all()) expect((await box(link)).height).toBeGreaterThanOrEqual(44);
    await context.close();
  }
});

test('search names its shortcut without a key-cap: aria-keyshortcuts and a platform-aware title', async ({ page }) => {
  for (const width of [320, 700, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/blog/');
    const search = page.locator('[data-site-header] [data-search-link]');
    await expect(search).toHaveAccessibleName('Search articles');
    const isApple = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
    await expect(search).toHaveAttribute('aria-keyshortcuts', isApple ? 'Meta+K' : 'Control+K');
    await expect(search).toHaveAttribute('title', `Search articles (${isApple ? '⌘K' : 'Ctrl+K'})`);
    // No permanent key-cap in the nav at any width.
    await expect(search).not.toContainText(/Ctrl|⌘/);
    await expect(page.locator('[data-site-header] kbd, [data-site-header] [data-mod-key]')).toHaveCount(0);
    // Hovering shows only the native title: the link does not change size or move.
    const before = await box(search);
    if (!isMobileProject()) await search.hover();
    expect(await box(search)).toEqual(before);
  }
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`search is a utility: a mauve tint in a hairline box when current, never the underline (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    for (const width of [320, 390, 700, 1024, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/search/');
      const header = page.locator('[data-site-header]');
      const search = header.locator('[data-search-link]');
      await expect(search).toHaveAttribute('aria-current', 'page');
      await expect(header.locator('[data-nav-underline], .site-nav-underline')).toHaveCount(0);
      const state = await search.evaluate((node) => {
        const marker = getComputedStyle(node, '::before');
        const linkBox = node.getBoundingClientRect();
        return {
          colour: getComputedStyle(node).color,
          mauve: getComputedStyle(document.documentElement).getPropertyValue('--primary'),
          background: marker.backgroundColor,
          border: marker.borderTopColor,
          borderWidth: marker.borderTopWidth,
          insetTop: parseFloat(marker.top),
          insetBottom: parseFloat(marker.bottom),
          height: linkBox.height,
        };
      });
      expect(state.background, `${width}px tint`).not.toBe('rgba(0, 0, 0, 0)');
      expect(state.border, `${width}px hairline`).not.toBe('rgba(0, 0, 0, 0)');
      expect(state.borderWidth).toBe('1px');
      // The box sits inside the 44px target, so it never protrudes like an underline would.
      expect(state.insetTop).toBeGreaterThanOrEqual(6);
      expect(state.insetBottom).toBeGreaterThanOrEqual(6);
      expect(state.height).toBeGreaterThanOrEqual(44);
      const mauve = await page.locator('.site-brand .text-primary').evaluate((node) => getComputedStyle(node).color);
      expect(state.colour, 'current search is tinted mauve').toBe(mauve);
      if (width >= 640) {
        // Even padding: 8px from the icon on the left and from the last letter on the right.
        const [marker, icon, words] = await search.evaluate((node) => {
          const style = getComputedStyle(node, '::before');
          const linkBox = node.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(node.querySelector('.site-nav-search-label')!.firstChild!);
          const text = range.getBoundingClientRect();
          const tracking = parseFloat(getComputedStyle(node).letterSpacing);
          return [
            { left: linkBox.left + parseFloat(style.left), right: linkBox.right - parseFloat(style.right) },
            node.querySelector('svg')!.getBoundingClientRect().left,
            text.right - tracking,
          ];
        });
        expect(icon - marker.left).toBeCloseTo(8, 0);
        expect(marker.right - words).toBeCloseTo(8, 0);
      }

      // Elsewhere Search carries neither box nor tint.
      await page.goto('/tags/');
      const idle = await page.locator('[data-site-header] [data-search-link]').evaluate((node) => getComputedStyle(node, '::before').backgroundColor);
      expect(idle).toBe('rgba(0, 0, 0, 0)');
    }
  });
}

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
    const label = await focused.evaluate((node) => node.getAttribute('aria-label') ?? node.textContent?.replace(/\s+/g, ' ').trim());
    expect(label).toBe(name);
    expect(await focused.evaluate((node) => getComputedStyle(node).boxShadow), `${name} shows a focus ring`).not.toBe('none');
  }
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-theme-toggle]')).toBeFocused();
  expect(await page.locator('[data-theme-toggle]').evaluate((node) => getComputedStyle(node).boxShadow)).not.toBe('none');
});

for (const [width, iconsShown] of [[1280, true], [700, false]] as const) {
  test(`the current-page underline spans the visible icon, gap and label at ${width}px, not the hint or padding`, async ({ page }) => {
    test.skip(isMobileProject());
    await page.setViewportSize({ width, height: 800 });
    for (const [route, name] of [['/blog/', 'Blog'], ['/tags/', 'Tags'], ['/about/', 'About']] as const) {
      await page.goto(route);
      const link = page.locator('[data-site-header]').getByRole('link', { name, exact: true });
      const line = link.locator('[data-nav-underline]');
      const [underline, words, target] = [await box(line), await wordsBox(link.locator('.site-nav-label')), await box(link)];
      const icon = link.locator('svg.site-nav-icon');
      if (iconsShown) {
        const iconBox = await box(icon);
        expect(underline.x, `${route} starts at the icon`).toBeCloseTo(iconBox.x, 0);
        expect(Math.round(words.x - (iconBox.x + iconBox.width)), `${route} 6px gap`).toBe(6);
      } else {
        await expect(icon).toBeHidden();
        expect(underline.x, `${route} starts at the words`).toBeCloseTo(words.x, 0);
      }
      expect(underline.x + underline.width, `${route} ends with the words`).toBeCloseTo(words.right, 0);
      expect(underline.height).toBe(2);
      expect(underline.x).toBeGreaterThanOrEqual(target.x);
      expect(underline.x + underline.width).toBeLessThanOrEqual(target.x + target.width);
    }
  });
}

interface Frame {
  path: string;
  headerTop: number;
  headerBottom: number;
  lines: Array<{ left: number; width: number; top: number; bottom: number; offset: number }>;
  pseudo: string[];
  transitionName: string;
}

// Records every painted frame's header and underline geometry, across client-side navigations.
async function startFrames(page: Page) {
  await page.evaluate(() => {
    const store = window as unknown as { __frames: unknown[]; __sampling: boolean };
    store.__frames = [];
    store.__sampling = true;
    const tick = () => {
      if (!store.__sampling) return;
      const header = document.querySelector<HTMLElement>('[data-site-header]');
      const nav = header?.querySelector('nav');
      if (header && nav) {
        const headerBox = header.getBoundingClientRect();
        const navBox = nav.getBoundingClientRect();
        const lines = [...header.querySelectorAll<HTMLElement>('[data-nav-underline]')];
        store.__frames.push({
          path: location.pathname,
          headerTop: headerBox.top,
          headerBottom: headerBox.bottom,
          lines: lines.map((line) => {
            const lineBox = line.getBoundingClientRect();
            return { left: lineBox.left - navBox.left, width: lineBox.width, top: lineBox.top, bottom: lineBox.bottom, offset: lineBox.top - headerBox.top };
          }),
          pseudo: [...new Set(document.getAnimations().map((animation) => (animation.effect as KeyframeEffect | null)?.pseudoElement).filter(Boolean))] as string[],
          transitionName: lines[0] ? getComputedStyle(lines[0]).viewTransitionName : 'none',
        });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

// Enough frames to show the header and line holding still, whatever the browser's paint rate.
const MIN_FRAMES = 4;

// Headless WebKit can paint a whole view transition in two or three frames under load. Rather than
// depend on that rate, keep sampling until Astro's transition has finished (it removes
// data-astro-transition from <html> in both the native and fallback paths) and MIN_FRAMES are in.
// The extra frames show the settled page, which must pass the same checks.
async function stopFramesAfterTransition(page: Page): Promise<Frame[]> {
  await page.waitForFunction((min) => {
    const store = window as unknown as { __frames: Frame[] };
    return !document.documentElement.hasAttribute('data-astro-transition') && store.__frames.length >= min;
  }, MIN_FRAMES);
  return stopFrames(page);
}

async function stopFrames(page: Page): Promise<Frame[]> {
  return page.evaluate(() => {
    const store = window as unknown as { __frames: Frame[]; __sampling: boolean };
    store.__sampling = false;
    return store.__frames;
  });
}

async function settledUnderline(page: Page, name: string) {
  const link = page.locator('[data-site-header]').getByRole('link', { name, exact: true });
  await expect(link).toHaveAttribute('aria-current', 'page');
  await expect.poll(() => link.locator('[data-nav-underline]').evaluate((line) => line.getAnimations().length)).toBe(0);
  return page.locator('[data-site-header]').evaluate((header, linkName) => {
    const nav = header.querySelector('nav')!.getBoundingClientRect();
    const link = [...header.querySelectorAll('a')].find((node) => (node.getAttribute('aria-label') ?? node.textContent?.replace(/\s+/g, ' ').trim()) === linkName)!;
    const label = link.querySelector('.site-nav-label')!.getBoundingClientRect();
    return { left: label.left - nav.left, width: label.width };
  }, name);
}

// Every frame keeps the line inside the header at one fixed height, with no snapshot of its own.
function expectLineFollowsHeader(frames: Frame[], context: string) {
  expect(frames.length, context).toBeGreaterThanOrEqual(MIN_FRAMES);
  const offsets = new Set<number>();
  for (const frame of frames) {
    // The sticky header never moves: it sits at the top of the viewport in every frame.
    expect(Math.abs(frame.headerTop), `${context}: header locked at the top`).toBeLessThanOrEqual(0.5);
    expect(frame.lines.length, `${context}: one line at most`).toBeLessThanOrEqual(1);
    expect(frame.transitionName, context).toBe('none');
    expect(frame.pseudo.filter((name) => /underline|site-header/.test(name)), `${context}: no separate snapshot morph`).toEqual([]);
    for (const line of frame.lines) {
      offsets.add(Math.round(line.offset));
      expect(line.top, `${context}: line inside the header`).toBeGreaterThanOrEqual(frame.headerTop - 0.5);
      expect(line.bottom, `${context}: line inside the header`).toBeLessThanOrEqual(frame.headerBottom + 0.5);
    }
  }
  expect([...offsets], `${context}: no vertical movement within the header`).toHaveLength(1);
}

test('the underline slides horizontally between links within the header', async ({ page, browserName }) => {
  test.skip(isMobileProject());
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/blog/');
  const from = await settledUnderline(page, 'Blog');
  // The slide itself, read as the new page is swapped in: a horizontal-only animation of translate
  // and width, held at the old link until the view transition is ready to paint.
  await page.evaluate(() => {
    const store = window as unknown as { __slide?: unknown };
    document.addEventListener('astro:after-swap', () => {
      const animation = document.querySelector('[data-site-header] [data-nav-underline]')?.getAnimations()[0];
      if (!animation) return;
      const effect = animation.effect as KeyframeEffect;
      store.__slide = { keyframes: effect.getKeyframes().map(({ translate, width }) => ({ translate, width })), timing: effect.getTiming(), heldAtStart: animation.playState === 'paused' && Number(animation.currentTime) === 0 };
    }, { once: true });
  });
  await startFrames(page);
  await page.locator('[data-site-header]').getByRole('link', { name: 'About', exact: true }).click();
  const to = await settledUnderline(page, 'About');
  const frames = await stopFramesAfterTransition(page);
  expectLineFollowsHeader(frames, 'desktop slide');

  const onNewPage = frames.filter((frame) => frame.path === '/about/' && frame.lines.length === 1);
  expect(onNewPage.length).toBeGreaterThan(0);
  // No blank frame: the line is drawn in every frame of the new page.
  expect(frames.filter((frame) => frame.path === '/about/' && frame.lines.length === 0)).toEqual([]);
  const slide = await page.evaluate(() => (window as unknown as { __slide?: { keyframes: Array<{ translate: string; width: string }>; timing: EffectTiming; heldAtStart: boolean } }).__slide);
  expect(slide, 'a slide animation runs').toBeTruthy();
  expect(slide!.heldAtStart).toBe(true);
  expect(slide!.timing).toMatchObject({ duration: 300, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  const [start, end] = [slide!.keyframes[0]!, slide!.keyframes.at(-1)!];
  const [shiftX, shiftY = '0px'] = start.translate.split(' ');
  expect(parseFloat(shiftX!)).toBeCloseTo(from.left - to.left, 0);
  expect(parseFloat(shiftY), 'no vertical component').toBe(0);
  expect(parseFloat(start.width)).toBeCloseTo(from.width, 0);
  expect(end.translate.split(' ').map(parseFloat)).toEqual(end.translate.includes(' ') ? [0, 0] : [0]);
  expect(parseFloat(end.width)).toBeCloseTo(to.width, 0);

  const lefts = onNewPage.map((frame) => frame.lines[0]!.left);
  // Painted frames travel from the old link, through intermediate positions, and never overshoot.
  // Headless WebKit can paint the whole 300ms in one frame, so the in-between check skips it there.
  if (browserName !== 'webkit') expect(lefts.some((left) => left > from.left + 4 && left < to.left - 4), 'intermediate frames').toBe(true);
  for (const left of lefts) {
    expect(left).toBeGreaterThanOrEqual(from.left - 0.5);
    expect(left).toBeLessThanOrEqual(to.left + 0.5);
  }
  for (let index = 1; index < lefts.length; index++) expect(lefts[index]).toBeGreaterThanOrEqual(lefts[index - 1]! - 0.5);
  expect(onNewPage.at(-1)!.lines[0]).toMatchObject({ left: expect.closeTo(to.left, 0), width: expect.closeTo(to.width, 0) });
});

test('a tap straight after a deep phone scroll keeps the header and underline locked in place', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  const header = page.locator('[data-site-header]');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  // Tap at once: the header is already in view, so there is nothing to wait for.
  await startFrames(page);
  await header.getByRole('link', { name: 'Tags', exact: true }).click();
  const to = await settledUnderline(page, 'Tags');
  const frames = await stopFramesAfterTransition(page);
  expectLineFollowsHeader(frames, 'tap after a deep scroll');
  expect(frames.filter((frame) => frame.path === '/tags/' && frame.lines.length === 0)).toEqual([]);
  expect(frames.at(-1)!.lines[0]).toMatchObject({ left: expect.closeTo(to.left, 0), width: expect.closeTo(to.width, 0) });
});

test('Back, Forward and quick successive taps keep the header still and the underline settled', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/tags/');
  await page.locator('[data-site-header]').getByRole('link', { name: 'Blog', exact: true }).click();
  await expect(page).toHaveURL(/\/blog\/$/);
  await page.locator('.post-row-title a').first().click();
  await expect(page.locator('article h1')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

  await startFrames(page);
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/tags\/$/);
  const tags = await settledUnderline(page, 'Tags');
  let frames = await stopFramesAfterTransition(page);
  expectLineFollowsHeader(frames, 'Back from a deep scroll');
  expect(frames.at(-1)!.lines[0]).toMatchObject({ left: expect.closeTo(tags.left, 0), width: expect.closeTo(tags.width, 0) });

  await startFrames(page);
  await page.goForward();
  await expect(page).toHaveURL(/\/blog\/$/);
  const blogAgain = await settledUnderline(page, 'Blog');
  frames = await stopFramesAfterTransition(page);
  expectLineFollowsHeader(frames, 'Forward');
  expect(frames.at(-1)!.lines[0]).toMatchObject({ left: expect.closeTo(blogAgain.left, 0), width: expect.closeTo(blogAgain.width, 0) });

  // Rapid route changes: a second tap lands mid-slide, and the line still ends under the last link.
  await startFrames(page);
  const header = page.locator('[data-site-header]');
  await header.getByRole('link', { name: 'About', exact: true }).click();
  await header.getByRole('link', { name: 'Tags', exact: true }).click();
  await expect(page).toHaveURL(/\/tags\/$/);
  const last = await settledUnderline(page, 'Tags');
  frames = await stopFramesAfterTransition(page);
  expectLineFollowsHeader(frames, 'rapid route changes');
  expect(frames.at(-1)!.lines[0]).toMatchObject({ left: expect.closeTo(last.left, 0), width: expect.closeTo(last.width, 0) });

  // Scrolling away and back to the top leaves header and line where they were.
  await startFrames(page);
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(100);
  frames = await stopFrames(page);
  for (const frame of frames) expect(Math.abs(frame.headerTop)).toBeLessThanOrEqual(0.5);
  expect(await settledUnderline(page, 'Tags')).toEqual(last);
});

// Waits until the page stops scrolling; the site scrolls smoothly, so focus and anchors animate.
async function scrollSettled(page: Page) {
  await page.evaluate(() => new Promise<void>((resolve) => {
    let last = Number.NaN;
    let still = 0;
    const tick = () => {
      const y = window.scrollY;
      still = y === last ? still + 1 : 0;
      last = y;
      if (still >= 4) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
}

// One swipe, with the finger moving up the screen to scroll down (direction 1) or down it to scroll up
// (-1). Mobile Chromium gets real touch events, with momentum; desktop Chromium a wheel scroll gesture;
// other engines step the scroll as a swipe's stream of scroll events would.
async function swipe(page: Page, browserName: string, direction: 1 | -1) {
  const viewport = page.viewportSize()!;
  const distance = Math.round(viewport.height * 0.6);
  if (browserName === 'chromium') {
    const session = await page.context().newCDPSession(page);
    const x = Math.round(viewport.width / 2);
    if (isMobileProject()) {
      const fromY = Math.round(viewport.height / 2 + (direction * distance) / 2);
      const toY = fromY - direction * distance;
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: fromY }] });
      for (let step = 1; step <= 12; step++) {
        await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: fromY + ((toY - fromY) * step) / 12 }] });
        await page.waitForTimeout(16);
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await session.send('Input.synthesizeScrollGesture', { x, y: Math.round(viewport.height / 2), yDistance: -direction * distance, speed: 1600, gestureSourceType: 'mouse' });
    }
    await session.detach();
  } else {
    for (let step = 0; step < 10; step++) {
      await page.evaluate((delta) => window.scrollBy({ top: delta, behavior: 'instant' }), (direction * distance) / 10);
      await page.waitForTimeout(16);
    }
  }
  await scrollSettled(page);
}

test('the header stays sticky and fully in view through swipes at phone, landscape and desktop sizes', async ({ page, browserName }) => {
  // Seven sizes, each with four swipes that settle their momentum.
  test.setTimeout(120_000);
  for (const viewport of [
    { width: 320, height: 740 },
    { width: 360, height: 780 },
    { width: 390, height: 844 },
    { width: 412, height: 915 },
    { width: 667, height: 375 },
    { width: 844, height: 390 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/blog/windows-subsystem-for-linux-wsl/');
    const header = page.locator('[data-site-header]');
    const height = await header.evaluate((node) => node.getBoundingClientRect().height);
    expect(height, `${viewport.width}×${viewport.height} header stays compact`).toBeLessThanOrEqual(57);
    expect(await header.evaluate((node) => getComputedStyle(node).position)).toBe('sticky');

    await startFrames(page);
    await swipe(page, browserName, 1);
    await swipe(page, browserName, 1);
    const deep = await page.evaluate(() => window.scrollY);
    await swipe(page, browserName, -1);
    await swipe(page, browserName, 1);
    const frames = await stopFrames(page);
    expect(deep, `${viewport.width}×${viewport.height} swipes scrolled the page`).toBeGreaterThan(300);
    expect(frames.length).toBeGreaterThan(4);
    for (const frame of frames) {
      expect(Math.abs(frame.headerTop), `${viewport.width}×${viewport.height} header top`).toBeLessThanOrEqual(0.5);
      expect(frame.headerBottom - frame.headerTop, `${viewport.width}×${viewport.height} header fully shown`).toBeCloseTo(height, 0);
    }
    await expect(header).toHaveAttribute('data-scrolled', '');
    expect(await header.evaluate((node) => getComputedStyle(node).transform)).toBe('none');
    await expect(header.getByRole('link', { name: 'Blog', exact: true })).toBeInViewport();
  }
});

test('keyboard focus moving back up an article is never hidden under the header', async ({ page }) => {
  // Sixty focus steps, each waiting for the smooth scroll to settle: slow in WebKit under load.
  test.setTimeout(90_000);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 760 });
    await page.goto('/blog/windows-subsystem-for-linux-wsl/');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.locator('[data-back-to-top]').focus();
    let checked = 0;
    for (let step = 0; step < 30; step++) {
      await page.keyboard.press('Shift+Tab');
      await scrollSettled(page);
      const focused = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement | null;
        if (!element || element === document.body || element.closest('[data-site-header]') || !element.closest('main')) return null;
        const elementBox = element.getBoundingClientRect();
        return { name: element.textContent?.trim().slice(0, 40), top: elementBox.top, headerBottom: document.querySelector('[data-site-header]')!.getBoundingClientRect().bottom };
      });
      if (!focused) continue;
      checked++;
      expect(focused.top, `${width}px: "${focused.name}" clears the header`).toBeGreaterThanOrEqual(focused.headerBottom - 1);
    }
    expect(checked, `${width}px: focus visited article links`).toBeGreaterThan(5);
  }
});

test('with reduced motion the underline changes in place', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/blog/');
  await startFrames(page);
  await page.locator('[data-site-header]').getByRole('link', { name: 'Tags', exact: true }).click();
  const to = await settledUnderline(page, 'Tags');
  const frames = await stopFrames(page);
  for (const frame of frames.filter((item) => item.path === '/tags/')) {
    expect(frame.lines[0]).toMatchObject({ left: expect.closeTo(to.left, 0), width: expect.closeTo(to.width, 0) });
  }
});

test('the footer keeps its credit together and Source, Medium and RSS on one row at phone widths', async ({ page }) => {
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const route of ['/search/', '/blog/']) {
      await page.goto(route);
      const footer = page.getByRole('contentinfo');
      const centre = async (name: string) => {
        const linkBox = await box(footer.getByRole('link', { name, exact: true }));
        // Firefox reports 43.99988 where rows above end on a fraction of a pixel.
        expect(linkBox.height, `${name} at ${width}px`).toBeGreaterThanOrEqual(43.99);
        return Math.round(linkBox.y + linkBox.height / 2);
      };
      const [source, medium, rss] = [await centre('Source'), await centre('Medium'), await centre('RSS')];
      expect(new Set([source, medium, rss]).size, `${route} at ${width}px: Source, Medium and RSS share a row`).toBe(1);
      const credit = await footer.locator('p').first().locator('> span').first().evaluate((node) => {
        const tops = [...node.getClientRects()].map((rect) => Math.round(rect.top));
        return new Set(tops).size;
      });
      expect(credit, `${route} at ${width}px: the credit stays on one line`).toBe(1);
      await centre('Nirmal Katariya');
    }
  }
});
