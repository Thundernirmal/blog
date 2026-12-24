import { readdir, readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { XMLParser } from 'fast-xml-parser';
import { MIN_INDEXABLE_TAG_POSTS, SITE } from '../../src/config';
import { publishedPosts, tagCounts } from './posts';
import { brokenLinks, builtPages, pageHead, sitemapEntries } from './site-files';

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
  // Pages keeps only the last rule for a path, so "/" has one, with both its headers.
  expect(headers.match(/^\/$/gm)).toHaveLength(1);
  expect(headers).toContain(`\n/\n  Link: <${css}>; rel=preload; as=style, <${router}>; rel=preload; as=script; crossorigin\n  Cache-Control: public, max-age=60, stale-while-revalidate=600\n`);
});

test('exactly one cache rule covers each page, so the click can use what the hover fetched', async () => {
  const headers = await readFile('dist/_headers', 'utf8');
  const cached = [...headers.matchAll(/^(\/\S*)\n(?: {2}.*\n)*? {2}Cache-Control: (.*)$/gm)];
  for (const path of builtPages().keys()) {
    if (path === '/404.html') continue; // No link leads there.
    const rules = cached.filter(([, pattern]) => pattern!.endsWith('*') ? path.startsWith(pattern!.slice(0, -1)) : path === pattern);
    expect(rules.map(([, , value]) => value), path).toEqual(['public, max-age=60, stale-while-revalidate=600']);
  }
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

test('every internal link, picture and anchor leads somewhere', () => {
  const { broken, checked } = brokenLinks();
  expect(broken).toEqual([]);
  expect(checked).toBeGreaterThan(100);
});

test('the sitemap lists exactly the pages search engines may index, with the date each last changed', () => {
  const entries = sitemapEntries();
  const pages = builtPages();
  expect([...entries.keys()].sort()).toEqual([...pages].filter(([, html]) => !pageHead(html).noindex).map(([path]) => path).sort());
  for (const [tag, count] of tagCounts()) expect(entries.has(`/tags/${tag}/`), tag).toBe(count >= MIN_INDEXABLE_TAG_POSTS);

  const changed = new Map(publishedPosts().map(({ path, tags }) => {
    const { published, modified } = pageHead(pages.get(path)!);
    return [path, { date: modified ?? published!, tags }];
  }));
  const newest = (tag?: string) => [...changed.values()].filter(({ tags }) => !tag || tags.includes(tag)).map(({ date }) => date).sort().at(-1);
  for (const [path, { date }] of changed) expect(entries.get(path), path).toBe(date);
  for (const path of ['/', '/blog/', '/tags/']) expect(entries.get(path), path).toBe(newest());
  for (const [path, date] of entries) {
    const tag = /^\/tags\/(.+)\/$/.exec(path)?.[1];
    if (tag) expect(date, path).toBe(newest(tag));
  }
});

test('each page names itself as canonical, and each article describes itself', () => {
  const pages = builtPages();
  for (const [path, html] of pages) expect(pageHead(html).canonical, path).toBe(`${SITE.url}${path}`);
  for (const { path, title, tags } of publishedPosts()) {
    const { structuredData, published, modified, tags: named } = pageHead(pages.get(path)!);
    expect(named, path).toEqual(tags);
    expect(structuredData, path).toHaveLength(1);
    expect(structuredData[0], path).toMatchObject({
      '@type': 'BlogPosting', headline: title, datePublished: published, dateModified: modified ?? published, mainEntityOfPage: `${SITE.url}${path}`,
    });
  }
});

test('the feed names its author and its own address the way feed readers expect', async () => {
  const xml = await readFile('dist/rss.xml', 'utf8');
  const { rss } = new XMLParser({ ignoreAttributes: false, isArray: (name) => name === 'item' }).parse(xml);
  expect(rss['@_xmlns:dc']).toBe('http://purl.org/dc/elements/1.1/');
  expect(rss.channel['atom:link']).toEqual({ '@_href': `${SITE.url}/rss.xml`, '@_rel': 'self', '@_type': 'application/rss+xml' });
  for (const item of rss.channel.item) {
    expect(item['dc:creator']).toBe(SITE.author);
    // RSS allows only an email address here.
    expect(item.author).toBeUndefined();
  }
  const stylesheet = /<\?xml-stylesheet href="([^"]+)"\?>/.exec(xml)?.[1];
  expect(await readFile(`dist${stylesheet}`, 'utf8')).toContain('This is an RSS feed');
});

test('article pictures are sized to their column, and only a first one near the top loads at once', () => {
  const pages = builtPages();
  for (const { path } of publishedPosts()) {
    const prose = pages.get(path)!.split('article-prose').at(-1)!;
    const pictures = [...prose.matchAll(/<img [^>]*data-astro-image[^>]*>/g)];
    pictures.forEach(({ 0: picture, index }, place) => {
      expect(picture, path).toContain('sizes="(min-width: 64rem) 45rem, calc(100vw - 2rem)"');
      const textBefore = prose.slice(0, index).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').length;
      if (place > 0 || textBefore > 1000) expect(picture, path).toContain('loading="lazy"');
      else if (textBefore < 350) expect(picture, path).toContain('loading="eager" fetchpriority="high"');
    });
  }
});
