import { expect, test } from '@playwright/test';

// The site with one post, which has no photograph, no headings, no tags and no neighbours.
for (const width of [320, 1440]) {
  test(`one plain post fills every page at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/', '/blog/', '/blog/only-note/', '/tags/']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      await expect(page.getByRole('heading', { level: 1 }), path).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.body.offsetWidth), path).toBe(0);
    }
    await page.goto('/blog/');
    await expect(page.getByRole('navigation', { name: 'Blog pagination' })).toHaveCount(0);
    await page.goto('/blog/only-note/');
    await expect(page.getByRole('navigation', { name: 'Article navigation' })).toHaveCount(0);
    await page.goto('/');
    await page.getByRole('list', { name: 'Latest articles' }).getByRole('link', { name: 'The only note' }).click();
    await expect(page.getByRole('heading', { name: 'The only note', level: 1 })).toBeVisible();
  });
}
