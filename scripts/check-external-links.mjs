import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { createDocument } from '@mixmark-io/domino';
import { SITE } from '../src/config.ts';

const SITE_ROOT = path.resolve('dist');
const OUTPUT = path.resolve('link-report/external-links.json');
const MAX_REDIRECTS = 6;
// Many sites answer an automated request with one of these although the page is fine.
const CHECK_BY_HAND = [401, 403, 429];
// Dead since before the import. The articles are exact copies of Medium, so these links stay.
const KNOWN_DEAD = new Set([
  'https://docs.google.com/document/d/1jjbSyxgDUzlJwn9nXFaw8QRgbF5W_5jzAOcQxRhklHo/edit?usp=sharing',
  'https://www.stephendiehl.com/blog/crypto-absurd.html',
]);

/** Every external address linked from the built pages, with the pages that link to it. */
async function collectLinks() {
  const files = (await readdir(SITE_ROOT, { recursive: true })).filter((file) => file.endsWith('.html')).sort();
  if (!files.length) throw new Error('No pages in dist/. Run `npm run build` first.');
  const links = new Map();
  for (const file of files) {
    const document = createDocument(await readFile(path.join(SITE_ROOT, file), 'utf8'));
    const page = `/${file.replace(/(^|\/)index\.html$/, '$1')}`;
    for (const anchor of document.querySelectorAll('a[href]')) {
      const href = anchor.getAttribute('href');
      if (!/^https?:\/\//i.test(href)) continue;
      const url = new URL(href);
      if (url.origin === SITE.url) continue;
      url.hash = '';
      links.set(url.href, (links.get(url.href) ?? new Set()).add(page));
    }
  }
  return links;
}

async function request(url) {
  const redirects = [];
  let finalUrl = url;
  try {
    while (redirects.length <= MAX_REDIRECTS) {
      const response = await fetch(finalUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; link-checker/1.0)' },
        redirect: 'manual',
        signal: AbortSignal.timeout(15_000),
      });
      await response.body?.cancel();
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        const to = new URL(location, finalUrl).href;
        redirects.push({ status: response.status, from: finalUrl, to });
        finalUrl = to;
        continue;
      }
      const classification = response.ok ? 'ok' : CHECK_BY_HAND.includes(response.status) ? 'check by hand' : 'dead';
      return { finalUrl, status: response.status, classification, redirects };
    }
    return { finalUrl, classification: 'dead', redirects, error: 'Too many redirects' };
  } catch (error) {
    return { finalUrl, classification: 'dead', redirects, error: error.cause?.message ?? error.message };
  }
}

async function inspectLink([url, pages]) {
  let result = await request(url);
  if (result.classification === 'dead' && !KNOWN_DEAD.has(url)) {
    await wait(2_000);
    result = await request(url);
  }
  if (result.classification === 'dead' && KNOWN_DEAD.has(url)) result.classification = 'known dead';
  return { url, ...result, pages: [...pages] };
}

const links = [...await collectLinks()];
const results = [];
for (let index = 0; index < links.length; index += 5) {
  results.push(...await Promise.all(links.slice(index, index + 5).map(inspectLink)));
}

const counts = {};
for (const { classification } of results) counts[classification] = (counts[classification] ?? 0) + 1;
await mkdir(path.dirname(OUTPUT), { recursive: true });
await writeFile(OUTPUT, `${JSON.stringify({ generatedAt: new Date().toISOString(), counts, results }, null, 2)}\n`);

for (const classification of ['known dead', 'check by hand', 'dead']) {
  for (const result of results.filter((entry) => entry.classification === classification)) {
    const pages = result.pages.length > 3 ? `${result.pages.length} pages` : result.pages.join(', ');
    console.log(`${classification}: ${result.url} (${result.status ?? result.error}), on ${pages}`);
  }
}
console.log(`Checked ${links.length} external links: ${JSON.stringify(counts)}`);
console.log(`Report: ${path.relative(process.cwd(), OUTPUT)}`);
if (counts.dead) process.exitCode = 1;
