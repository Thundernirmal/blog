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
    const [iconBox, words] = [await box(svg), await wordsBox(link.locator('.site-nav-label'))];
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

for (const [width, iconsShown] of [[1280, true], [700, false]] as const) {
  test(`the current-page underline spans the visible icon, gap and label at ${width}px, not the hint or padding`, async ({ page }) => {
    test.skip(isMobileProject());
    await page.setViewportSize({ width, height: 800 });
    for (const [route, name] of [['/blog/', 'Blog'], ['/tags/', 'Tags'], ['/about/', 'About'], ['/search/', 'Search articles']] as const) {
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
      if (route === '/search/') {
        const hint = await box(link.locator('[data-mod-key]'));
        expect(underline.x + underline.width, 'the ⌘K hint is left out').toBeLessThan(hint.x - 6);
      }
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
    const link = [...header.querySelectorAll('a')].find((node) => (node.getAttribute('aria-label') ?? node.textContent?.replace(/Ctrl K|⌘K/, '').replace(/\s+/g, ' ').trim()) === linkName)!;
    const label = link.querySelector('.site-nav-label')!.getBoundingClientRect();
    return { left: label.left - nav.left, width: label.width };
  }, name);
}

// Every frame keeps the line inside the header at one fixed height, with no snapshot of its own.
function expectLineFollowsHeader(frames: Frame[], context: string) {
  // Headless WebKit paints view transitions at a few frames per second, so only a handful is required.
  expect(frames.length, context).toBeGreaterThanOrEqual(4);
  const offsets = new Set<number>();
  for (const frame of frames) {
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
  const frames = await stopFrames(page);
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

test('a phone tap during the header reveal keeps the underline inside the header', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/blog/windows-subsystem-for-linux-wsl/');
  const header = page.locator('[data-site-header]');
  await page.evaluate(() => window.scrollTo(0, 1500));
  if ((page.viewportSize()?.width ?? 0) < 640) await expect(header).toHaveAttribute('data-scroll-state', 'hidden');
  // Scroll back up just enough to start the reveal, and tap before it finishes.
  await page.evaluate(() => window.scrollBy(0, -60));
  await expect(header).toHaveAttribute('data-scroll-state', 'visible');
  await startFrames(page);
  await header.getByRole('link', { name: 'Tags', exact: true }).click();
  const to = await settledUnderline(page, 'Tags');
  const frames = await stopFrames(page);
  expectLineFollowsHeader(frames, 'phone mid-reveal tap');
  expect(frames.filter((frame) => frame.path === '/tags/' && frame.lines.length === 0)).toEqual([]);
  const last = frames.at(-1)!;
  expect(last.headerTop).toBeCloseTo(0, 0);
  expect(last.lines[0]).toMatchObject({ left: expect.closeTo(to.left, 0), width: expect.closeTo(to.width, 0) });
});

test('Back from a deep scroll and quick successive taps leave the underline settled in the header', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/tags/');
  await page.locator('[data-site-header]').getByRole('link', { name: 'Blog', exact: true }).click();
  await expect(page).toHaveURL(/\/blog\/$/);
  await page.getByRole('link', { name: /^Read article/ }).first().click();
  await expect(page.locator('article h1')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

  await startFrames(page);
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/tags\/$/);
  const tags = await settledUnderline(page, 'Tags');
  let frames = await stopFrames(page);
  expectLineFollowsHeader(frames, 'Back from a deep scroll');
  expect(frames.at(-1)!.lines[0]).toMatchObject({ left: expect.closeTo(tags.left, 0), width: expect.closeTo(tags.width, 0) });

  // Rapid route changes: a second tap lands mid-slide, and the line still ends under the last link.
  await startFrames(page);
  const header = page.locator('[data-site-header]');
  await header.getByRole('link', { name: 'About', exact: true }).click();
  await header.getByRole('link', { name: 'Blog', exact: true }).click();
  await expect(page).toHaveURL(/\/blog\/$/);
  const blog = await settledUnderline(page, 'Blog');
  frames = await stopFrames(page);
  expectLineFollowsHeader(frames, 'rapid route changes');
  expect(frames.at(-1)!.lines[0]).toMatchObject({ left: expect.closeTo(blog.left, 0), width: expect.closeTo(blog.width, 0) });

  // Scrolling back to the top keeps it in place.
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(header).toHaveAttribute('data-scroll-state', 'visible');
  expect(await settledUnderline(page, 'Blog')).toEqual(blog);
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
        expect(linkBox.height, `${name} at ${width}px`).toBeGreaterThanOrEqual(44);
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
