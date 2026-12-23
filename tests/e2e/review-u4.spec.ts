import { expect, test, type Page } from '@playwright/test';
import { publishedPosts } from './posts';
import { expectScroll, followInPlace, scrollSettled } from './scroll';

// The article page: byline, age note, contents list, pictures and sharing.
const WSL = '/blog/windows-subsystem-for-linux-wsl/';
// The articles brought over from Medium. A new one may have neither a link there nor a contents list.
const imported = publishedPosts().filter(({ path }) => [
  WSL,
  '/blog/guide-to-computer-storage/',
  '/blog/features-that-are-nice-to-have-e1-mobile-madness/',
  '/blog/noobs-point-of-view-on-cryptocurrency/',
].includes(path));
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 1024;

test('an article names its author beside the date on the first phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  for (const { path } of publishedPosts()) {
    await page.goto(path);
    const author = page.locator('article header').getByRole('link', { name: 'Nirmal Katariya' });
    await expect(author, path).toHaveAttribute('href', '/about/');
    await expect(author).toBeInViewport({ ratio: 1 });
    const [name, date] = [await author.boundingBox(), await page.locator('article header time').first().boundingBox()];
    expect(Math.abs(name!.y - date!.y), `${path}: one line`).toBeLessThan(4);
    await expect(page.locator('.byline')).toHaveText(/^By Nirmal Katariya · [A-Z][a-z]+ \d+, \d{4} · /);
    // Listings share the date line, so the name stays outside it.
    await expect(page.locator('article header [data-post-meta]')).not.toContainText('Nirmal');
  }
});

test('every imported article says when it was written and links to Medium at its end, in a new tab', async ({ page }) => {
  expect(imported).toHaveLength(4);
  for (const { path, date } of imported) {
    await page.goto(path);
    await expect(page.getByRole('note')).toHaveText(`Written in ${date.slice(-4)} and kept as published on Medium. Some details are out of date.`);
    const link = page.locator('main').getByRole('link', { name: 'First published on Medium (opens in a new tab)' });
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('href', /^https:\/\/medium\.com\//);
    const [box, text] = [await link.boundingBox(), await page.locator('.article-prose').boundingBox()];
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.y).toBeGreaterThan(text!.y + text!.height);
  }
});

test('the up-right arrow always means a new tab', async ({ page }) => {
  for (const route of ['/', '/blog/', WSL, '/about/']) {
    await page.goto(route);
    const targets = await page.locator('a:has(.lucide-arrow-up-right)').evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).target));
    expect(targets.length, route).toBeGreaterThan(0);
    expect(new Set(targets), route).toEqual(new Set(['_blank']));
  }
});

test('pictures stand on a light ground in both themes', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.goto('/blog/guide-to-computer-storage/');
    const ground = await page.getByAltText('NVM Express logo').evaluate((image) => getComputedStyle(image).backgroundColor);
    expect(ground, colorScheme).toBe('rgb(230, 233, 239)');
  }
});

for (const [width, height] of [[320, 800], [390, 844], [844, 390]] as const) {
  test(`every contents link lands clear of both bars at ${width}x${height}`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    for (const { path } of imported) {
      await page.goto(path);
      const list = page.locator('details[data-table-of-contents]');
      const ids = await list.locator('a').evaluateAll((links) => links.map((link) => decodeURIComponent((link as HTMLAnchorElement).hash.slice(1))));
      expect(ids.length, path).toBeGreaterThan(2);
      for (const [index, id] of ids.entries()) {
        // Clicked where it stands: Playwright's own click waits and scrolls first, dozens of times over.
        await list.evaluate((node: HTMLDetailsElement, at) => {
          node.querySelector('summary')!.click();
          node.querySelectorAll('a')[at]!.click();
        }, index);
        await expect(list).not.toHaveAttribute('open');
        await scrollSettled(page);
        const { gap, atEnd } = await page.evaluate((target) => ({
          gap: document.getElementById(target)!.getBoundingClientRect().top
            - document.querySelector('details[data-table-of-contents]')!.getBoundingClientRect().bottom,
          atEnd: innerHeight + scrollY >= document.documentElement.scrollHeight - 2,
        }), id);
        expect(gap, `${path}#${id}`).toBeGreaterThanOrEqual(8);
        if (!atEnd) expect(gap, `${path}#${id}`).toBeLessThanOrEqual(40);
      }
    }
  });
}

test('a section followed from Home lands on its heading in an article full of code', async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Any stylesheet the router does not wait for arrives late, and must not move the section away.
  await page.route(/\/_astro\/ec\..*\.css$/, async (route) => {
    await new Promise((resolve) => { setTimeout(resolve, 500); });
    await route.continue();
  });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await followInPlace(page, `main a[href="${WSL}#wsl-1-vs-wsl-2"]`);
    await expect(page).toHaveURL(/#wsl-1-vs-wsl-2$/);
    await expect(page.locator('.article-prose .expressive-code').first()).toBeAttached();
    // The router waits for stylesheets in the head only, so none may come with the text.
    await expect(page.locator('body link[rel="stylesheet"]')).toHaveCount(0);
    await page.waitForLoadState('networkidle');
    await scrollSettled(page);
    const gap = await page.evaluate(() => {
      const bars = [...document.querySelectorAll('[data-site-header], details[data-table-of-contents]')];
      const heading = document.getElementById('wsl-1-vs-wsl-2')!.getBoundingClientRect().top;
      return heading - Math.max(...bars.map((bar) => bar.getBoundingClientRect().bottom));
    });
    expect(gap, `${width}px`).toBeGreaterThanOrEqual(8);
    expect(gap, `${width}px`).toBeLessThanOrEqual(40);
  }
});

test('the contents line stays under the header, and its list fits the screen without moving the page', async ({ page, browserName }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [width, height] of [[320, 800], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    // Opening the same address again would restore its scroll in WebKit.
    await page.goto('about:blank');
    await page.goto(WSL);
    const list = page.locator('details[data-table-of-contents]');
    const summary = list.locator('summary');
    await expect(list.locator('[data-toc-current]')).toHaveText('');
    await page.evaluate(() => window.scrollTo(0, 2500));
    await expectScroll(page, 2500);
    await expect(list.locator('[data-toc-current]')).not.toHaveText('');
    const header = (await page.locator('[data-site-header]').boundingBox())!;
    const line = (await list.boundingBox())!;
    expect(Math.abs(line.y - (header.y + header.height))).toBeLessThanOrEqual(1.5);
    expect(line.height).toBeGreaterThanOrEqual(44);

    // Neither focusing the line nor opening its list scrolls the page or moves the text.
    const heading = page.locator('#references');
    const before = (await heading.boundingBox())!.y;
    await summary.evaluate((node: HTMLElement) => node.focus());
    await page.keyboard.press('Enter');
    await expect(list).toHaveAttribute('open');
    await expectScroll(page, 2500);
    expect(Math.abs((await heading.boundingBox())!.y - before)).toBeLessThanOrEqual(1);
    const menu = (await list.locator('ol').boundingBox())!;
    expect(menu.y + menu.height).toBeLessThanOrEqual(height);

    // WebKit keeps links out of the Tab order unless the reader asks for them.
    if (browserName !== 'webkit') {
      for (const [index, link] of (await list.locator('a').all()).entries()) {
        await page.keyboard.press('Tab');
        // Firefox stops at a scrolling box before what is in it.
        if (index === 0 && await list.locator('ol').evaluate((node) => node === document.activeElement)) await page.keyboard.press('Tab');
        await expect(link).toBeFocused();
        const box = (await link.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(menu.y - 1);
        expect(box.y + box.height).toBeLessThanOrEqual(menu.y + menu.height + 1);
      }
      await expectScroll(page, 2500);
      // Focus that moves on never ends up under the list.
      await page.keyboard.press('Tab');
      await expect(list).not.toHaveAttribute('open');
      await summary.evaluate((node: HTMLElement) => node.focus());
      await page.keyboard.press('Enter');
      await expect(list).toHaveAttribute('open');
    }
    await page.keyboard.press('Escape');
    await expect(list).not.toHaveAttribute('open');
    await expect(summary).toBeFocused();
    await summary.evaluate((node: HTMLElement) => node.click());
    await expect(list).toHaveAttribute('open');
    await page.mouse.click(4, height - 4);
    await expect(list).not.toHaveAttribute('open');
  }
});

test('focus moving back up an article never hides under the bars', async ({ page, browserName }) => {
  test.slow();
  test.skip(browserName === 'webkit', 'WebKit keeps links out of the Tab order unless the reader asks for them');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [width, height] of [[320, 800], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(WSL);
    await page.locator('[data-share-button]').focus();
    let stops = 0;
    for (; stops < 60; stops += 1) {
      await page.keyboard.press('Shift+Tab');
      await scrollSettled(page);
      const focused = await page.evaluate(() => {
        const node = document.activeElement as HTMLElement;
        const line = document.querySelector('details[data-table-of-contents]')!;
        return {
          inText: Boolean(node.closest('.article-prose')),
          inLine: line.contains(node),
          name: node.textContent?.trim().slice(0, 40),
          clear: node.getBoundingClientRect().bottom - line.getBoundingClientRect().bottom,
        };
      });
      if (focused.inLine) break;
      if (focused.inText) expect(focused.clear, `${focused.name} at ${width}px`).toBeGreaterThan(8);
    }
    expect(stops).toBeGreaterThan(5);
    expect(stops).toBeLessThan(60);
  }
});

test('a wrapped command continues further in than it starts', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(WSL);
  // Where each visual row of a wrapped line begins, relative to its first.
  const indents = await page.locator('.article-prose .ec-line .code').evaluateAll((lines) => lines.flatMap((line) => {
    const range = document.createRange();
    range.selectNodeContents(line);
    const rows = new Map<number, number>();
    for (const box of range.getClientRects()) {
      if (box.width > 0) rows.set(Math.round(box.top), Math.min(rows.get(Math.round(box.top)) ?? Infinity, box.left));
    }
    const [first, ...rest] = [...rows.entries()].sort(([a], [b]) => a - b).map(([, left]) => left);
    return rest.map((left) => left - first);
  }));
  expect(indents.length).toBeGreaterThan(0);
  for (const indent of indents) expect(indent).toBeGreaterThan(8);
});

for (const height of [800, 1400]) {
  test(`a followed contents link moves the marker once, at 1280x${height}`, async ({ page }) => {
    test.skip(isPhone(page));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 1280, height });
    await page.goto(WSL);
    const rail = page.locator('.toc-list');
    await expect(rail.locator('[aria-current="location"]')).toHaveAttribute('href', '#timeline');
    await rail.evaluate((list) => {
      const store = window as unknown as { marked: string[] };
      store.marked = [];
      new MutationObserver(() => {
        const hash = list.querySelector('[aria-current]')?.getAttribute('href');
        if (hash && hash !== store.marked.at(-1)) store.marked.push(hash);
      }).observe(list, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
    });
    const marked = () => page.evaluate(() => (window as unknown as { marked: string[] }).marked);

    const followed: string[] = [];
    for (const id of ['#references', '#wsl-1-vs-wsl-2', '#what-next-']) {
      const link = rail.locator(`a[href="${id}"]`);
      const from = await page.evaluate(() => window.scrollY);
      await link.click();
      await expect.poll(() => page.evaluate(() => window.scrollY)).not.toBe(from);
      await scrollSettled(page);
      followed.push(id);
      expect(await marked()).toEqual(followed);
    }

    // The reader takes over again as soon as they scroll.
    await page.mouse.move(900, 400);
    await page.mouse.wheel(0, -20_000);
    await expect(rail.locator('a[href="#timeline"]')).toHaveAttribute('aria-current', 'location');
  });
}

test('a very long word wraps inside both contents lists', async ({ page }) => {
  await page.goto(WSL);
  const list = page.locator(`${isPhone(page) ? 'details' : 'nav'}[data-table-of-contents]`);
  if (isPhone(page)) await list.locator('summary').click();
  const widths = await list.evaluate((node) => {
    const links = [...node.querySelectorAll<HTMLElement>('[data-toc-link]')];
    links[1]!.textContent = 'w'.repeat(60);
    const box = links[1]!.closest('ol')!.getBoundingClientRect();
    return {
      list: node.getBoundingClientRect().width,
      overflow: Math.max(...links.map((link) => link.getBoundingClientRect().right - box.right)),
      text: links[1]!.scrollWidth - links[1]!.clientWidth,
    };
  });
  if (!isPhone(page)) expect(widths.list).toBe(272);
  expect(widths.overflow).toBeLessThanOrEqual(0.5);
  expect(widths.text).toBeLessThanOrEqual(0);
});

test('contents links draw their focus ring inside themselves, where the list cannot clip it', async ({ page }) => {
  await page.goto(WSL);
  const list = page.locator(`${isPhone(page) ? 'details' : 'nav'}[data-table-of-contents]`);
  // By keyboard throughout, so that every engine shows the focus.
  if (isPhone(page)) await list.locator('summary').focus();
  await page.keyboard.press(isPhone(page) ? 'Enter' : 'Shift');
  const link = list.locator('a').first();
  await expect(link).toBeVisible();
  await link.focus();
  expect(await link.evaluate((node) => getComputedStyle(node).boxShadow)).toMatch(/0px 0px 0px 3px inset/);
});

test('high contrast marks the current section, not all the others', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium' || isPhone(page), 'Only Chromium emulates forced colours');
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await page.goto(WSL);
  const colours = await page.locator('.toc-list').evaluate((list) => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.cssText = 'forced-color-adjust: none; color: Highlight';
    const highlight = getComputedStyle(probe).color;
    probe.remove();
    return { marker: getComputedStyle(list, '::before').backgroundColor, highlight, page: getComputedStyle(document.body).backgroundColor };
  });
  expect(colours.marker).toBe(colours.highlight);
  expect(colours.marker).not.toBe(colours.page);
});

test.describe('pictures shown well below their size', () => {
  const STORE = 'Microsoft Store page listing Linux distributions available for WSL';

  test('open at full size by pointer and keyboard, and hand focus back', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(WSL);
    const opener = page.getByRole('button', { name: `Enlarge: ${STORE}` });
    const dialog = page.getByRole('dialog', { name: 'Enlarged picture' });
    await opener.scrollIntoViewIfNeeded();
    const scroll = await scrollSettled(page);
    const picture = dialog.getByAltText(STORE);

    for (const [open, close] of [['click', 'Escape'], ['Enter', 'button'], ['click', 'backdrop']] as const) {
      if (open === 'click') await opener.click();
      else await page.keyboard.press(open);
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
      // The largest file on offer, at its own size, inside a panel that fits the screen.
      const largest = await opener.locator('img').evaluate((image: HTMLImageElement) => new URL(image.srcset.match(/(\S+) 1024w/)![1]!, location.href).href);
      await expect(picture).toHaveAttribute('src', largest);
      await expect.poll(() => picture.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.clientWidth])).toEqual([1024, 1024]);
      const box = (await dialog.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      expect(box.y + box.height).toBeLessThanOrEqual(844);
      if (close === 'Escape') await page.keyboard.press('Escape');
      else if (close === 'button') await dialog.getByRole('button', { name: 'Close' }).click();
      else await page.mouse.click(195, 2);
      await expect(dialog).toBeHidden();
      await expect(opener).toBeFocused();
      expect(Math.abs((await scrollSettled(page)) - scroll)).toBeLessThanOrEqual(1);
    }
  });

  test('open at the place tapped, and in the middle from the icon or the keyboard', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    // The place is right from the start, not only once the large file has arrived.
    await page.route(/\/_astro\/.*\.(webp|png|jpe?g|avif)$/, async (route) => {
      if (await page.locator('[data-image-dialog][open]').count()) return;
      await route.continue();
    });
    await page.goto(WSL);
    const opener = page.getByRole('button', { name: 'Enlarge: Windows Control Panel' });
    const view = page.locator('[data-image-view]');
    await opener.scrollIntoViewIfNeeded();
    await scrollSettled(page);
    const { width, height } = (await opener.locator('img').boundingBox())!;

    const ways = [
      // The red box in this screenshot, which the top left corner cuts off.
      { at: 0.43, open: () => opener.click({ position: { x: width * 0.43, y: height * 0.35 } }) },
      { at: 0.02, open: () => opener.click({ position: { x: width * 0.02, y: height * 0.35 } }) },
      { at: 0.98, open: () => opener.click({ position: { x: width * 0.98, y: height * 0.35 } }) },
      { at: 0.5, open: () => opener.locator('svg').click() },
      { at: 0.5, open: () => opener.press('Enter') },
    ];
    for (const { at, open } of ways) {
      await open();
      await expect(page.getByRole('dialog', { name: 'Enlarged picture' })).toBeVisible();
      const seen = await view.evaluate((element) => ({ left: element.scrollLeft, shown: element.clientWidth, full: element.scrollWidth }));
      expect(seen.full).toBe(1024);
      const wanted = Math.min(Math.max(at * seen.full - seen.shown / 2, 0), seen.full - seen.shown);
      expect(Math.abs(seen.left - wanted), `opened at ${at}`).toBeLessThanOrEqual(4);
      await page.keyboard.press('Escape');
    }
  });

  test('leave room for the whole focus ring on Close', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(WSL);
    await page.getByRole('button', { name: `Enlarge: ${STORE}` }).press('Enter');
    const close = page.getByRole('dialog', { name: 'Enlarged picture' }).getByRole('button', { name: 'Close' });
    await expect(close).toBeFocused();
    const room = await close.evaluate((button) => {
      const box = button.getBoundingClientRect();
      const bar = button.closest('form')!.getBoundingClientRect();
      return Math.min(box.top - bar.top, bar.bottom - box.bottom, box.left - bar.left, bar.right - box.right);
    });
    expect(room).toBeGreaterThanOrEqual(3);
  });

  test('open by touch', async ({ page, hasTouch }) => {
    test.skip(!hasTouch);
    await page.goto(WSL);
    await page.getByRole('button', { name: `Enlarge: ${STORE}` }).tap();
    await expect(page.getByRole('dialog', { name: 'Enlarged picture' })).toBeVisible();
  });

  test('keep small pictures, and every picture without scripts, as plain pictures', async ({ page, browser, baseURL }) => {
    await page.goto('/blog/guide-to-computer-storage/');
    await expect(page.getByRole('button', { name: /^Enlarge: Inside a Samsung/ })).toHaveCount(isPhone(page) ? 1 : 0);
    await expect(page.getByAltText('NVM Express logo')).toBeVisible();
    await expect(page.getByRole('button', { name: /NVM Express/ })).toHaveCount(0);

    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const plain = await context.newPage();
    await plain.goto(WSL);
    await expect(plain.getByAltText(STORE)).toBeVisible();
    await expect(plain.locator('.article-prose button.image-zoom')).toHaveCount(0);
    // Sharing needs a script too, so its button is not offered.
    await expect(plain.locator('[data-share-button]')).toBeHidden();
    await context.close();
  });

  test('still work once each after moving between articles', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(WSL);
    await expect(page.locator('.image-zoom').first()).toBeVisible();
    await followInPlace(page, '.breadcrumb-link');
    await expect(page).toHaveURL(/\/blog\/$/);
    await followInPlace(page, `.post-row-title a[href="${WSL}"]`);
    await expect(page).toHaveURL(new RegExp(`${WSL}$`));
    const opener = page.getByRole('button', { name: `Enlarge: ${STORE}` });
    await expect(opener).toHaveCount(1);
    await opener.click();
    await expect(page.getByRole('dialog', { name: 'Enlarged picture' }).locator('img')).toHaveCount(1);
  });
});

test('native sharing gets the title, the summary and the address without its section', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => { (window as Window & { shared?: ShareData }).shared = data; },
    });
  });
  await page.goto(`${WSL}?utm_source=x#references`);
  const shared = () => page.evaluate(() => (window as Window & { shared?: ShareData }).shared);
  // The script binds after load, so retry until the button responds.
  await expect(async () => {
    await page.locator('[data-share-button]').click();
    expect(await shared()).toBeTruthy();
  }).toPass();
  expect(await shared()).toEqual({
    title: 'Windows Subsystem for Linux (WSL)',
    text: await page.locator('meta[name="description"]').getAttribute('content'),
    url: `https://blog.nirmalkatariya.com${WSL}`,
  });
  // The phone's own sheet gives the feedback.
  await expect(page.locator('[data-share-label]')).toHaveText('Share Article');
});

test('the code copy button copies the command as written', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value: string) => { (window as Window & { copied?: string }).copied = value; } },
    });
  });
  await page.goto(WSL);
  const block = page.locator('.article-prose .expressive-code').first();
  const button = block.locator('.copy button');
  await expect(async () => {
    await button.click();
    expect(await page.evaluate(() => (window as Window & { copied?: string }).copied)).toBeTruthy();
  }).toPass();
  const lines = await block.locator('.ec-line').evaluateAll((all) => all.map((line) => line.textContent!.replace(/\n$/, '')));
  expect(await page.evaluate(() => (window as Window & { copied?: string }).copied)).toBe(lines.join('\n'));
});
