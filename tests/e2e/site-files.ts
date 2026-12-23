import { globSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import { SITE } from '../../src/config';

/** Every built page by its address, with its HTML. */
export function builtPages() {
  return new Map(globSync('**/*.html', { cwd: 'dist' }).sort().map((file) =>
    [`/${file.replaceAll('\\', '/').replace(/(^|\/)index\.html$/, '$1')}`, readFileSync(`dist/${file}`, 'utf8')]));
}

const decode = (value: string) => value.replace(/&#(?:x([\da-f]+)|(\d+));/gi, (_, hex, decimal) => String.fromCodePoint(hex ? parseInt(hex, 16) : Number(decimal)))
  .replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');

/** Links, pictures and scripts of the site itself that lead nowhere, and anchors that name no element. */
export function brokenLinks(pages = builtPages()) {
  const files = new Set(globSync('**/*', { cwd: 'dist' }).map((file) => `/${file.replaceAll('\\', '/')}`));
  const ids = new Map([...pages].map(([path, html]) => [path, new Set([...html.matchAll(/\sid="([^"]*)"/g)].map(([, id]) => decode(id!)))]));
  const broken: string[] = [];
  let checked = 0;
  for (const [path, html] of pages) {
    const markup = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, (block) => block.slice(0, block.indexOf('>') + 1));
    const links = [...markup.matchAll(/<[a-z][^>]*?\s(?:href|src)="([^"]*)"/g)].map(([, link]) => link!);
    const candidates = [...markup.matchAll(/\ssrcset="([^"]*)"/g)].flatMap(([, set]) => set!.split(',').map((entry) => entry.trim().split(/\s+/)[0]!));
    for (const link of [...links, ...candidates].map(decode)) {
      const url = new URL(link, new URL(path, SITE.url));
      if (url.origin !== new URL(SITE.url).origin) continue;
      checked += 1;
      const target = decodeURIComponent(url.pathname);
      const anchor = decodeURIComponent(url.hash.slice(1));
      if (!pages.has(target) && !files.has(posix.normalize(target))) broken.push(`${path} → ${link}: no such page or file`);
      else if (anchor && !ids.get(target)?.has(anchor)) broken.push(`${path} → ${link}: no such anchor`);
    }
  }
  return { broken, checked };
}

/** The sitemap's addresses with the day each last changed. */
export function sitemapEntries() {
  const parser = new XMLParser({ isArray: (name) => name === 'url', parseTagValue: false });
  const entries: { loc: string; lastmod?: string }[] = parser.parse(readFileSync('dist/sitemap-0.xml', 'utf8')).urlset.url;
  return new Map(entries.map(({ loc, lastmod }) => [new URL(loc).pathname, lastmod]));
}

/** What a page's head tells search engines. */
export function pageHead(html: string) {
  const meta = (name: string) => [...html.matchAll(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`, 'g'))].map(([, content]) => decode(content!));
  return {
    canonical: decode(/<link rel="canonical" href="([^"]*)"/.exec(html)?.[1] ?? ''),
    noindex: meta('robots').includes('noindex'),
    published: meta('article:published_time')[0],
    modified: meta('article:modified_time')[0],
    tags: meta('article:tag'),
    structuredData: [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(([, json]) => JSON.parse(json!)),
  };
}
