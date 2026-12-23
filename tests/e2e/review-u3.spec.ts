import { readFileSync } from 'node:fs';
import { expect, test, type Locator } from '@playwright/test';
import { buttonVariants } from '../../src/components/ui/button';
import { publishedPosts } from './posts';

const articles = publishedPosts().map(({ path }) => path);
const wsl = '/blog/windows-subsystem-for-linux-wsl/';

/** Contrast of each element's colour, as painted, against the first solid background behind it. */
async function contrasts(elements: Locator, property: 'color' | 'textDecorationColor' | 'borderTopColor') {
  return elements.evaluateAll((nodes, property) => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    // Draws the colours over each other, so a translucent one counts as it looks.
    const luminance = (...layers: string[]) => {
      for (const color of layers) {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
      }
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((value) => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    return nodes.filter((node) => node.checkVisibility()).map((node) => {
      const grounds: string[] = [];
      for (let box: Element | null = node; box; box = box.parentElement) grounds.unshift(getComputedStyle(box).backgroundColor);
      const [first, second] = [luminance('#fff', ...grounds, getComputedStyle(node)[property]), luminance('#fff', ...grounds)];
      return {
        text: node.textContent!.trim().slice(0, 40),
        contrast: (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05),
      };
    });
  }, property);
}

// Two screenshots for each kind of control, and WebKit is slow to take them on the home page, so that comes in two parts.
for (const [route, part, parts] of [['/', 1, 2], ['/', 2, 2], [wsl, 1, 1], ['/blog/', 1, 1], ['/tags/', 1, 1], ['/search/?q=linux', 1, 1]] as const) {
  test(`every kind of control on ${route} shows its focus in high-contrast mode (${part} of ${parts})`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    await page.goto(route);
    test.skip(!(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)), 'this browser has no high-contrast mode');
    if (route.startsWith('/search')) await expect(page.locator('.pf-result').first()).toBeVisible();
    // Focus set by a script shows a ring only after a key press.
    await page.keyboard.press('Tab');
    const count = await page.evaluate(() => {
      const kinds = new Set<string>();
      for (const node of document.querySelectorAll<HTMLElement>('a[href], button, input, summary')) {
        if (node.tabIndex < 0 || !node.checkVisibility({ visibilityProperty: true })) continue;
        const kind = `${node.tagName} ${node.className} ${node.parentElement!.tagName} ${node.parentElement!.className}`;
        if (kinds.has(kind)) continue;
        node.dataset.kind = String(kinds.size);
        kinds.add(kind);
      }
      // The same page without outlines, to compare with.
      const style = document.createElement('style');
      style.id = 'no-outline';
      style.media = 'not all';
      style.textContent = ':root:root :focus-visible, :root:root :focus-visible::after { outline-style: none !important; }';
      document.head.append(style);
      return kinds.size;
    });
    expect(count).toBeGreaterThan(5);

    for (let kind = part - 1; kind < count; kind += parts) {
      const control = page.locator(`[data-kind="${kind}"]`);
      await control.scrollIntoViewIfNeeded();
      await control.focus();
      await expect(control).toBeInViewport();
      const { width, height } = page.viewportSize()!;
      const box = (await control.boundingBox())!;
      const [x, y] = [Math.max(0, box.x - 8), Math.max(0, box.y - 8)];
      const clip = { x, y, width: Math.min(width, box.x + box.width + 8) - x, height: Math.min(height, box.y + box.height + 8) - y };
      const shots: Buffer[] = [];
      for (const media of ['not all', 'all']) {
        await page.locator('#no-outline').evaluate((style: HTMLStyleElement, value) => { style.media = value; }, media);
        shots.push(await page.screenshot({ clip }));
      }
      await page.locator('#no-outline').evaluate((style: HTMLStyleElement) => { style.media = 'not all'; });
      const name = await control.evaluate((node) => `${node.className} "${node.textContent!.trim().slice(0, 30)}"`);
      expect(shots[0]!.equals(shots[1]!), `${name} looks the same with and without focus`).toBe(false);
    }
  });
}

test('high contrast underlines the current section, and boxes Search only on its own page', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium emulates forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  const edges = () => page.evaluate(() => {
    const underline = document.querySelector('[data-nav-underline]');
    return {
      underline: underline && getComputedStyle(underline).backgroundColor,
      search: getComputedStyle(document.querySelector('.site-nav-search')!, '::before').borderTopColor,
      page: getComputedStyle(document.body).backgroundColor,
    };
  });
  await page.goto('/tags/');
  const section = await edges();
  expect(section.underline).not.toBe(section.page);
  expect(section.search).toBe(section.page);
  await page.goto('/search/');
  const search = await edges();
  await expect.poll(async () => (await edges()).search).not.toBe(search.page);
});

test('pictures print no larger than they are, and no taller than half a page', async ({ page }) => {
  await page.goto('/blog/guide-to-computer-storage/');
  await page.emulateMedia({ media: 'print' });
  const pictures = await page.locator('.article-prose img').evaluateAll((images) =>
    images.map((image) => ({ name: (image as HTMLImageElement).alt, width: image.clientWidth, height: image.clientHeight, own: Number(image.getAttribute('width')) })));
  expect(pictures.length).toBeGreaterThan(3);
  expect(pictures.filter(({ width, height, own }) => width > own || height > 12 * 96 / 2.54 + 1)).toEqual([]);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the main button's ring stands clear of it in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/404.html');
    await page.keyboard.press('Tab');
    const button = await page.evaluateHandle((className) => {
      const probe = document.createElement('a');
      probe.href = '/';
      probe.className = className;
      probe.textContent = 'Probe';
      document.querySelector('main')!.append(probe);
      probe.focus();
      return probe;
    }, buttonVariants());
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    // A gap in the page's colour, then 3px of ring outside it.
    await expect.poll(() => button.evaluate((node) => getComputedStyle(node).boxShadow)).toContain(`${background} 0px 0px 0px 2px`);
    expect(await button.evaluate((node) => getComputedStyle(node).boxShadow)).toContain('0px 0px 0px 5px');
  });

  test(`underlines reach 3:1 for people who ask for more contrast in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, contrast: 'more', reducedMotion: 'reduce' });
    for (const [route, links] of [
      ['/', '.tag-link, .text-link, .footer-link'],
      [wsl, '.tag-link, .text-link, .footer-link, .article-prose a'],
    ] as const) {
      await page.goto(route);
      const underlines = await contrasts(page.locator(links), 'textDecorationColor');
      expect(underlines.length).toBeGreaterThan(5);
      expect(underlines.filter(({ contrast }) => contrast < 3), route).toEqual([]);
    }
  });

  test(`paper gets the words alone, dark on white, from ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, media: 'print' });
    for (const route of ['/', ...articles]) {
      await page.goto(route);
      await expect(page.locator('h1')).toBeVisible();
      for (const extra of ['.skip-link', '.site-header', 'nav', '.toc-disclosure', '#main-content ~ footer', 'dialog', 'script', '[data-share-control]', '.expressive-code .copy']) {
        await expect(page.locator(`body ${extra}`).filter({ visible: true }), `${extra} on ${route}`).toHaveCount(0);
      }
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 255, 255)');
      // Browsers leave backgrounds out, so every word has to stand on white.
      await page.addStyleTag({ content: '*, ::before, ::after { background: none !important; }' });
      const words = await contrasts(page.locator('main :is(h1, h2, h3, h4, p, li, a, span, strong, figcaption, code, th, td)'), 'color');
      expect(words.length).toBeGreaterThan(10);
      expect(words.filter(({ text, contrast }) => text && contrast < 4.5), route).toEqual([]);
    }
  });
}

test('commands in code blocks keep both dashes', async ({ page }) => {
  await page.goto(wsl);
  const code = page.locator('.article-prose .expressive-code').filter({ hasText: 'wsl --set-version' });
  const ligatures = await code.locator('pre, code, span').evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).fontVariantLigatures));
  expect(ligatures.length).toBeGreaterThan(3);
  expect(new Set(ligatures)).toEqual(new Set(['none']));
});

test('both copies of the Mocha palette are the same', () => {
  const css = readFileSync('src/styles/global.css', 'utf8');
  const palette = (selector: string) => {
    const [, block] = css.split(`${selector} {`);
    return block?.split('}')[0]!.replace(/\s+/g, ' ').trim();
  };
  const system = palette(':root:not([data-theme="latte"])');
  expect(system).toContain('--ctp-base: #1e1e2e;');
  expect(palette(':root[data-theme="mocha"]')).toBe(system);
});
