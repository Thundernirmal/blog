import { expect, type Page } from '@playwright/test';

// Waits until the page stops scrolling; the site scrolls smoothly, so focus and anchors animate.
export async function scrollSettled(page: Page) {
  return page.evaluate(() => new Promise<number>((resolve) => {
    let last = Number.NaN;
    let still = 0;
    const tick = () => {
      const y = window.scrollY;
      still = y === last ? still + 1 : 0;
      last = y;
      if (still >= 4) resolve(y);
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
}

/** The position a reader sees, whatever the router uses to remember it. */
export async function expectScroll(page: Page, expected: number) {
  await expect.poll(async () => Math.abs((await scrollSettled(page)) - expected)).toBeLessThanOrEqual(2);
}

/** Follows a link from where the page stands: Playwright's own click first scrolls a sticky header's link. */
export async function followInPlace(page: Page, selector: string) {
  await page.locator(selector).first().evaluate((link: HTMLElement) => link.click());
}
