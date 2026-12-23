import { readdir, readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// Contracts on the emitted HTML, headers and chunks. No browser engine changes
// them, so they run once, in desktop Chromium.
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Build output is browser-independent');
});

const scriptPaths = (paths: string[]) => paths.filter((path) => path.startsWith('/_astro/') && path.endsWith('.js'));

test('home preloads its stylesheet and shared router chunk through Pages headers', async ({ page }) => {
  const headers = await readFile('dist/_headers', 'utf8');
  await page.goto('/');
  const css = await page.locator('link[rel="stylesheet"]').first().getAttribute('href');
  const router = await page.evaluate(() => performance.getEntriesByType('resource')
    .map((entry) => new URL(entry.name).pathname).find((path) => path.startsWith('/_astro/router.')));
  expect(router).toBeTruthy();
  expect(headers).toContain(`\n/\n  Link: <${css}>; rel=preload; as=style, <${router}>; rel=preload; as=script; crossorigin\n`);
});

test('home loads few first-party scripts and neither React nor Pagefind', async ({ page, request }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const scripts = scriptPaths(await page.evaluate(() => performance.getEntriesByType('resource')
    .map((entry) => new URL(entry.name).pathname)));
  // Router entry, page prefetch entry, header and their one shared chunk.
  expect(scripts.length, scripts.join('\n')).toBeLessThanOrEqual(4);
  for (const path of scripts) {
    const source = await (await request.get(path)).text();
    expect(source, path).not.toContain('react.transitional.element');
    expect(source, path).not.toContain('customElements.define(`pagefind-');
  }
});

test('home keeps Search idle while ordinary article links warm on hover', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.locator('[data-search-link]').hover();
  const article = page.locator('main a[href^="/blog/"]:not([href="/blog/"])').first();
  const articleHref = await article.getAttribute('href');
  await page.waitForTimeout(200);
  await article.hover();
  await expect.poll(() => requests).toContain(articleHref);
  expect(requests.filter((path) => /^\/(search\/|pagefind\/|_astro\/search\.)/.test(path))).toEqual([]);
});

test('every Search link opts out of hover prefetch', async () => {
  for (const file of ['dist/index.html', 'dist/404.html']) {
    const html = await readFile(file, 'utf8');
    const links = html.match(/<a\b[^>]*href="\/search\/"[^>]*>/g) ?? [];
    expect(links.length, file).toBeGreaterThan(0);
    for (const link of links) expect(link, file).toContain('data-astro-prefetch="false"');
  }
});

test('a browser that cached an older Pagefind never pairs it with the current index', async ({ page }) => {
  const { version } = JSON.parse(await readFile('node_modules/pagefind/package.json', 'utf8'));
  // Pagefind's script, worker and wasm have the same names in every release, so the folder tells them apart.
  expect(await readdir('dist/pagefind')).toEqual([version]);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await page.goto('/search/?q=linux');
  await expect(page.locator('.pf-result-link').first()).toHaveAttribute('href', /^\/blog\//);
  const pagefind = requests.filter((path) => path.startsWith('/pagefind/'));
  expect(pagefind).toContain(`/pagefind/${version}/pagefind.js`);
  expect(pagefind.filter((path) => !path.startsWith(`/pagefind/${version}/`))).toEqual([]);

  // Within one release the index still changes, so only files named by their content may be kept for good.
  const kept = [...(await readFile('dist/_headers', 'utf8')).matchAll(/^(\/\S*)\n(?: {2}.*\n)*? {2}Cache-Control:.*immutable/gm)]
    .map(([, pattern]) => new RegExp(`^${pattern!.split('*').map((part) => part.replace(/[.\\/]/g, '\\$&')).join('.*')}$`));
  expect(kept.length).toBeGreaterThan(1);
  const files = (await readdir('dist/pagefind', { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => `/${entry.parentPath.replace(/^dist\/?/, '')}/${entry.name}`);
  const immutable = files.filter((file) => kept.some((pattern) => pattern.test(file)));
  expect(immutable.length).toBeGreaterThan(0);
  expect(immutable.filter((file) => !/_[\da-f]{7,}\.pf_(meta|index|fragment)$/.test(file))).toEqual([]);
});
