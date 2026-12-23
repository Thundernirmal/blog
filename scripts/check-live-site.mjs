import { chromium } from '@playwright/test';
import { XMLParser } from 'fast-xml-parser';
import { SITE } from '../src/config.ts';

// Checks the published site, or another address: `npm run check:live -- http://127.0.0.1:4321`.
const origin = new URL(process.argv[2] ?? SITE.url).origin;

/** @param {string} path */
async function get(path) {
  const response = await fetch(origin + path, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; site-check/1.0)' },
    redirect: 'manual',
    signal: AbortSignal.timeout(15_000),
  });
  return { status: response.status, body: await response.text() };
}

async function newestArticle() {
  const { status, body } = await get('/rss.xml');
  if (status !== 200) throw new Error(`/rss.xml answered ${status}, expected 200`);
  const parser = new XMLParser({ isArray: (name) => name === 'item', parseTagValue: false });
  const item = parser.parse(body).rss?.channel?.item?.[0];
  if (!item) throw new Error('/rss.xml lists no article');
  return { title: item.title, path: new URL(item.link).pathname };
}

/** Searches in a real browser, since the index, its script and its wasm all have to arrive and agree. */
async function checkSearch(article) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  try {
    const page = await browser.newPage();
    // Only read this site: anything else, such as the analytics beacon, would count the check as a visit.
    await page.route('**/*', (route) => {
      const request = route.request();
      return request.method() === 'GET' && new URL(request.url()).origin === origin ? route.continue() : route.abort();
    });
    await page.goto(`${origin}/search/?q=${encodeURIComponent(article.title)}`);
    await page.locator(`pagefind-results a[href^="${article.path}"]`).first().waitFor({ timeout: 20_000 });
  } finally {
    await browser.close();
  }
}

const article = await newestArticle();
const expected = new Map([
  ...['/', '/blog/', article.path, '/tags/', '/about/', '/search/', '/sitemap-index.xml', '/robots.txt'].map((path) => [path, 200]),
  ['/no-such-page/', 404],
]);
const problems = [];
for (const [path, status] of expected) {
  const answer = await get(path);
  console.log(answer.status, path);
  if (answer.status !== status) problems.push(`${path} answered ${answer.status}, expected ${status}`);
}
if (problems.length) throw new Error(problems.join('\n'));
await checkSearch(article);
console.log(`Search finds “${article.title}”.`);
console.log(`${origin} is healthy.`);
