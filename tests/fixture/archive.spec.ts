import { globSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { MIN_INDEXABLE_TAG_POSTS, POSTS_PER_PAGE, SITE } from '../../src/config';
import { publishedPosts, tagCounts } from '../e2e/posts';
import { brokenLinks, builtPages, pageHead, sitemapEntries } from '../e2e/site-files';

// The site built by scripts/build-fixture.mjs from 78 posts and a draft.
const pages = builtPages();
const posts = publishedPosts();
const archive = Array.from({ length: Math.ceil(posts.length / POSTS_PER_PAGE) }, (_, index) => (index === 0 ? '/blog/' : `/blog/page/${index + 1}/`));
// Against the body, as the space kept for a scrollbar would hide the first 15px.
const sidewaysScroll = () => document.documentElement.scrollWidth - document.body.offsetWidth;

test('the archive lists every post once, newest first, over eight pages', () => {
  expect(posts).toHaveLength(78);
  expect(archive).toHaveLength(8);
  expect([...pages.keys()].filter((path) => path === '/blog/' || path.startsWith('/blog/page/')).sort()).toEqual([...archive].sort());
  const listed = archive.flatMap((path) => [...pages.get(path)!.matchAll(/<h2 class="display post-row-title[^>]*><a href="([^"]*)"/g)].map(([, href]) => href));
  expect(listed).toEqual(posts.map(({ path }) => path));
});

test('no page, feed, sitemap, picture or search index knows of the draft', () => {
  const files = globSync('**/*', { cwd: 'dist' });
  expect(files.filter((file) => /draft/i.test(file))).toEqual([]);
  const leaks = files.filter((file) => /\.(html|xml|json|txt)$/.test(file))
    .filter((file) => /draft-note|draft-only-tag|Unfinished draft|Not for readers yet/.test(readFileSync(`dist/${file}`, 'utf8')));
  expect(leaks).toEqual([]);
  const [entry] = globSync('dist/pagefind/*/pagefind-entry.json');
  const { languages } = JSON.parse(readFileSync(entry!, 'utf8'));
  expect(languages.en.page_count).toBe(posts.length);
});

test('every internal link and anchor leads somewhere', () => {
  const { broken, checked } = brokenLinks(pages);
  expect(broken).toEqual([]);
  expect(checked).toBeGreaterThan(1000);
});

test('repeated headings get addresses of their own', () => {
  const ids = [...pages.get('/blog/note-01/')!.matchAll(/<h2 id="([^"]*)"/g)].map(([, id]) => id);
  expect(ids).toEqual(['first-part', 'setup', 'setup-1']);
});

test('the sitemap holds every indexable page, with the date it last changed', () => {
  const entries = sitemapEntries();
  const indexable = [...pages].filter(([, html]) => !pageHead(html).noindex).map(([path]) => path);
  expect([...entries.keys()].sort()).toEqual(indexable.sort());
  const counts = tagCounts(posts);
  expect(counts.size).toBeGreaterThanOrEqual(20);
  for (const [tag, count] of counts) expect(entries.has(`/tags/${tag}/`), tag).toBe(count >= MIN_INDEXABLE_TAG_POSTS);
  expect(entries.has('/tags/tag-20/')).toBe(false);

  expect(entries.get('/blog/note-01/')).toBe('2025-12-02T00:00:00.000Z');
  expect(entries.get('/blog/note-04/')).toBe('2025-11-10T00:00:00.000Z');
  // A list is as new as the newest post it is made from.
  expect(entries.get('/tags/tag-01/')).toBe('2025-12-02T00:00:00.000Z');
  for (const list of ['/', '/tags/', ...archive]) expect(entries.get(list), list).toBe('2099-01-01T00:00:00.000Z');
  expect(entries.get('/about/')).toBeUndefined();
});

test('each page names itself as canonical, and each article describes itself', () => {
  for (const [path, html] of pages) expect(pageHead(html).canonical, path).toBe(`${SITE.url}${path}`);
  for (const { path, title } of posts) {
    const { structuredData, published, modified } = pageHead(pages.get(path)!);
    expect(structuredData, path).toHaveLength(1);
    expect(structuredData[0], path).toMatchObject({
      '@type': 'BlogPosting', headline: title, datePublished: published, dateModified: modified ?? published, mainEntityOfPage: `${SITE.url}${path}`,
    });
  }
});

test('page numbers fit a 320px phone on every archive page', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  for (const [index, path] of archive.entries()) {
    await page.goto(path);
    const nav = page.getByRole('navigation', { name: 'Blog pagination' });
    await expect(nav.locator('[aria-current="page"]')).toHaveText(String(index + 1));
    expect(await page.evaluate(sidewaysScroll), path).toBe(0);
    const { left, right } = await nav.evaluate((element) => {
      const boxes = [...element.querySelectorAll('a')].map((link) => link.getBoundingClientRect());
      const page = element.getBoundingClientRect();
      return { left: Math.min(...boxes.map((box) => box.left)) - page.left, right: page.right - Math.max(...boxes.map((box) => box.right)) };
    });
    expect(left, path).toBeGreaterThanOrEqual(0);
    expect(right, path).toBeGreaterThanOrEqual(0);
  }
});

test('enlarged text wraps the page numbers instead of widening the page', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/blog/page/5/');
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  expect(await page.evaluate(sidewaysScroll)).toBe(0);
});

test('page numbers show the first, the last and the ones around, and step through the archive', async ({ page }) => {
  const numbers = () => page.getByRole('navigation', { name: 'Blog pagination' }).locator('li').allInnerTexts();
  for (const [path, expected] of [
    ['/blog/', '1 2 … 8'],
    ['/blog/page/3/', '1 2 3 4 … 8'],
    ['/blog/page/5/', '1 … 4 5 6 … 8'],
    ['/blog/page/8/', '1 … 7 8'],
  ] as const) {
    await page.goto(path);
    expect((await numbers()).map((text) => text.trim()).join(' '), path).toBe(expected);
  }
  await page.getByRole('link', { name: 'Previous', exact: true }).click();
  await expect(page).toHaveURL(/\/blog\/page\/7\/$/);
  await page.getByRole('link', { name: 'Page 1', exact: true }).click();
  await expect(page).toHaveURL(/\/blog\/$/);
  await page.getByRole('link', { name: 'Next', exact: true }).click();
  await expect(page).toHaveURL(/\/blog\/page\/2\/$/);
});

for (const [what, path] of [
  ['home', '/'],
  ['a long title', '/blog/note-03/'],
  ['a post without photograph or headings', '/blog/note-02/'],
  ['the tags', '/tags/'],
  ['a long tag', '/tags/a-tag-with-a-remarkably-long-name-that-has-to-wrap-somewhere/'],
] as const) {
  test(`${what} fits a 320px phone`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(sidewaysScroll)).toBe(0);
  });
}
