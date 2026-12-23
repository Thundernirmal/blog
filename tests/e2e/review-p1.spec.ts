import { existsSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { followInPlace } from './scroll';

const places = (page: Page) => page.locator('.terminal-body [data-missing-path]');
const expectPath = (page: Page, path: string) => expect(places(page)).toHaveText([path, path]);

test('the 404 terminal names the address that was asked for', async ({ page }) => {
  const response = await page.goto('/blog/no-such-note/?from=test#part');
  expect(response!.status()).toBe(404);
  await expectPath(page, '/blog/no-such-note/');
  await expect(page.locator('.terminal-body')).toContainText('cd: no such file or directory: /blog/no-such-note/');
});

test('the 404 terminal shows an address as text, never as HTML', async ({ page }) => {
  await page.goto('/%3Cimg%20src=x%20onerror=document.title=1%3E');
  await expectPath(page, '/%3Cimg%20src=x%20onerror=document.title=1%3E');
  await page.goto('/%3Cb%3Ebold%3C/b%3E');
  await expectPath(page, '/<b>bold</b>');
  await expect(places(page).locator('*')).toHaveCount(0);
  await page.goto('/%3Cimg/src=x/onerror=document.title=1%3E');
  await expectPath(page, '/<img/src=x/onerror=document.title=1>');
  await expect(page.locator('.terminal-body img')).toHaveCount(0);
  await expect(page).toHaveTitle(/^Page Not Found/);
});

test('the 404 terminal reads other scripts, and keeps characters that reorder text encoded', async ({ page }) => {
  await page.goto('/caf%C3%A9/%E0%A4%A8%E0%A5%8B%E0%A4%9F/');
  await expectPath(page, '/café/नोट/');
  await page.goto('/a%E2%80%AEb/');
  await expectPath(page, '/a%E2%80%AEb/');
});

test('the 404 terminal shortens a long address and fits the page', async ({ page }) => {
  await page.goto(`/start/${'long-'.repeat(60)}end/`);
  const text = (await places(page).first().textContent())!;
  expect(text).toHaveLength(60);
  expect(text).toMatch(/^\/start\/long-.*….*-end\/$/);
  await expectPath(page, text);
  // A break inside the address, rather than a line that scrolls sideways.
  await page.goto(`/${'x'.repeat(300)}`);
  expect(await page.locator('.terminal-body').evaluate((body) => body.scrollWidth - body.clientWidth)).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('the 404 terminal follows in-page navigation from one missing address to another, and Back', async ({ page }) => {
  await page.goto('/about/');
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));
  const follow = async (path: string) => {
    await page.evaluate((href) => {
      const link = document.createElement('a');
      link.id = 'to-missing';
      link.href = href;
      document.querySelector('main')!.append(link);
    }, path);
    await followInPlace(page, '#to-missing');
    await expect(page).toHaveURL((url) => url.pathname === path);
    await expectPath(page, path);
  };
  await follow('/first-missing/');
  await follow('/second-missing/');
  await page.goBack();
  await expect(page).toHaveURL(/\/first-missing\/$/);
  await expectPath(page, '/first-missing/');
  expect(await page.evaluate(() => 'sameDocument' in window), 'no full page load on the way').toBe(true);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the 404 terminal uses words that do not pretend to be the address', async ({ page }) => {
    await page.goto('/blog/no-such-note/');
    await expect(places(page)).toHaveText(['"the page you asked for"', 'the page you asked for']);
    await expect(page.locator('main')).not.toContainText('/requested/page');
  });
});

test('About says where the notes came from, how to report a mistake and how visits are counted', async ({ page }) => {
  await page.goto('/about/');
  const main = page.locator('main');
  await expect(main).toContainText('These notes began on Medium, and are kept here as they were published.');
  await expect(main).toContainText('I count visits with Cloudflare Web Analytics, which uses no cookies.');
  await expect(main).toContainText('straight-through processing: software that takes a transaction from start to finish');
  await expect(main).toContainText('Spotted a mistake? Tell me');
  for (const name of ['Email', 'Tell me']) {
    const link = main.getByRole('link', { name, exact: true });
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
});

test.describe('build output', () => {
  // No browser engine changes these files.
  test.beforeEach(({}, testInfo) => test.skip(testInfo.project.name !== 'chromium'));

  test('Cloudflare leaves the mail links as they are', () => {
    // It rewrites addresses to /cdn-cgi/ links, except between these comments.
    const html = readFileSync('dist/about/index.html', 'utf8');
    const open = html.replace(/<!--email_off-->.*?<!--\/email_off-->/gs, '');
    expect(html.match(/mailto:/g)).toHaveLength(2);
    expect(open).not.toMatch(/[\w.+-]+@nirmalkatariya\.com/);
  });

  test('feed addresses redirect for good, to a file that exists', () => {
    const rules = readFileSync('dist/_redirects', 'utf8').split('\n')
      .filter((line) => line.trim() && !line.startsWith('#'))
      .map((line) => line.split(/\s+/));
    expect(rules.map(([source]) => source)).toEqual(['/feed', '/feed/', '/rss', '/rss/']);
    for (const [source, target, status, ...rest] of rules) {
      expect(status, source).toBe('301');
      expect(rest, source).toEqual([]);
      expect(existsSync(`dist${target}`), `${source} leads to ${target}`).toBe(true);
    }
  });
});
