import { expect, test } from '@playwright/test';
import { publishedPosts } from './posts';

// The Bitcoin photograph is 1024px wide and follows one paragraph; the first picture in the WSL note is far down.
const NEAR_TOP = '/blog/noobs-point-of-view-on-cryptocurrency/';
const FAR_DOWN = '/blog/windows-subsystem-for-linux-wsl/';

test('an ordinary desktop screen loads an article picture near the size it shows', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name.startsWith('mobile'), 'Sets its own desktop screen');
  const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto(NEAR_TOP);
  const picture = page.locator('.article-prose img').first();
  await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.complete && image.currentSrc !== '')).toBe(true);
  const { chosen, sources, width } = await picture.evaluate((image: HTMLImageElement) => ({ chosen: image.currentSrc, sources: image.srcset, width: image.getBoundingClientRect().width }));
  expect(Math.round(width)).toBe(720);
  const size = sources.split(',').map((entry) => entry.trim().split(' ')).find(([path]) => chosen.endsWith(path!))?.[1];
  expect(size).toBe('750w');
  await context.close();
});

test('the pictures an article asks for are never smaller than their column', async ({ page }) => {
  for (const width of [320, 390, 768, 992, 1023, 1024, 1280, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(NEAR_TOP);
    const { asked, shown } = await page.locator('.article-prose').evaluate((prose) => {
      const probe = document.createElement('div');
      const [wide, narrow] = prose.querySelector('img')!.sizes.split(', ');
      const [, condition, wideWidth] = /^(\(.*?\)) (.+)$/.exec(wide!)!;
      probe.style.width = matchMedia(condition!).matches ? wideWidth! : narrow!;
      document.body.append(probe);
      return { asked: probe.getBoundingClientRect().width, shown: prose.getBoundingClientRect().width };
    });
    expect(asked, `${width}px`).toBeGreaterThanOrEqual(Math.floor(shown));
  }
});

test('only a picture near the top of an article loads before the reader gets there', async ({ page }) => {
  await page.goto(NEAR_TOP);
  const first = page.locator('.article-prose img').first();
  await expect(first).toHaveAttribute('loading', 'eager');
  await expect(first).toHaveAttribute('fetchpriority', 'high');
  await page.goto(FAR_DOWN);
  await expect(page.locator('.article-prose img[loading="eager"]')).toHaveCount(0);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the feed opens as a readable page in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/rss.xml');
    const newest = publishedPosts()[0]!;
    const look = await page.evaluate(() => {
      const style = (selector: string, pseudo?: string) => getComputedStyle(document.querySelector(selector)!, pseudo);
      return {
        root: document.documentElement.localName,
        note: style('rss', '::before').content,
        paper: style('rss').backgroundColor,
        title: style('item > title').display,
        titleText: document.querySelector('item > title')!.textContent,
        hidden: style('guid').display,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(look).toMatchObject({ root: 'rss', title: 'block', titleText: newest.title, hidden: 'none', overflow: 0 });
    expect(look.note).toContain('This is an RSS feed');
    // Latte and Mocha, spelled differently by each engine.
    expect(look.paper).toMatch(colorScheme === 'light' ? /239, 241, 245|0\.937/ : /30, 30, 46|0\.117/);
  });
}
