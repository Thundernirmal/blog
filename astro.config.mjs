// @ts-check
import { globSync, readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import expressiveCode from 'astro-expressive-code';
import tailwindcss from '@tailwindcss/vite';
import { unified } from '@astrojs/markdown-remark';
import { preloadAssets } from './scripts/preload-assets.mjs';

function rehypeAccessibleTables() {
  /** @param {{ children?: Array<Record<string, any>> }} tree */
  return (tree) => {
    /** @param {Record<string, any>} node */
    const wrapTables = (node) => {
      if (!Array.isArray(node.children)) return;
      node.children = node.children.map((child) => {
        if (child.type === 'element' && child.tagName === 'table') {
          return {
            type: 'element',
            tagName: 'div',
            properties: {
              className: ['table-scroll'],
              role: 'region',
              ariaLabel: 'Scrollable data table',
              tabIndex: 0,
            },
            children: [child],
          };
        }
        wrapTables(child);
        return child;
      });
    };
    wrapTables(tree);
  };
}

// The width of an article's text, .post-column in global.css: beside the contents, or the whole page. The page
// is some 65px narrower than the window, for its gutters and a scrollbar, so the 59rem there is about 64rem here.
const POST_IMAGE_SIZES = '(min-width: 64rem) 45rem, calc(100vw - 2rem)';
// About as much text as fits above a picture on the first screen of an article.
const FIRST_SCREEN_LINES = 8;
const CHARACTERS_PER_LINE = 75;

/** Sizes an article's pictures to its column, and loads the first at once when it is near the top. */
function rehypePostImages() {
  /** @param {Record<string, any>} tree */
  return (tree) => {
    let isFirst = true;
    let linesBefore = 0;
    /** @param {Record<string, any>} node */
    const visit = (node) => {
      if (node.type === 'text') linesBefore += node.value.trim().length / CHARACTERS_PER_LINE;
      // The last line of a block is seldom full, and a list's items are mostly short.
      if (/^(?:h[1-6]|li|p|tr)$/.test(node.tagName)) linesBefore += 0.5;
      if (node.type === 'element' && node.tagName === 'img') {
        node.properties.sizes = POST_IMAGE_SIZES;
        if (isFirst && linesBefore <= FIRST_SCREEN_LINES) {
          Object.assign(node.properties, { loading: 'eager', fetchpriority: 'high' });
        }
        isFirst = false;
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}

// The sitemap goes by the heads of the pages just built, so it cannot disagree with them.
const dist = new URL('./dist/', import.meta.url);
/** @param {string} pathname */
const readPage = (pathname) => readFileSync(new URL(`.${pathname}index.html`, dist), 'utf8');

/** @type {Array<{ pathname: string, modified: string, tags: string[] }> | undefined} */
let articles;
function getArticles() {
  return articles ??= globSync('blog/*/index.html', { cwd: dist }).flatMap((file) => {
    const pathname = `/${file.replaceAll('\\', '/').replace('index.html', '')}`;
    const html = readPage(pathname);
    /** @param {string} name */
    const meta = (name) => [...html.matchAll(new RegExp(`<meta property="article:${name}" content="([^"]*)"`, 'g'))].map(([, content]) => content ?? '');
    const modified = meta('modified_time')[0] ?? meta('published_time')[0];
    return modified ? [{ pathname, modified, tags: meta('tag') }] : [];
  });
}

/** When a page last changed: an article's own date, or the newest of the articles a list is made from. */
function getLastModified(/** @type {string} */ pathname) {
  const article = getArticles().find((article) => article.pathname === pathname);
  if (article) return article.modified;
  if (!/^\/(?:$|blog\/|tags\/)/.test(pathname)) return undefined;
  const tag = /^\/tags\/([^/]+)\/$/.exec(pathname)?.[1];
  return getArticles().filter(({ tags }) => !tag || tags.includes(tag)).map(({ modified }) => modified).sort().at(-1);
}

export default defineConfig({
  site: 'https://blog.nirmalkatariya.com',
  output: 'static',
  trailingSlash: 'always',
  // Two posts or pages at one address stop the build instead of one of them disappearing.
  prerenderConflictBehavior: 'error',
  // Warm ordinary links on hover. Search links opt out.
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  image: {
    layout: 'constrained',
    responsiveStyles: true,
  },
  markdown: {
    processor: unified({ rehypePlugins: [rehypeAccessibleTables, rehypePostImages] }),
  },
  integrations: [
    // Options live in ec.config.mjs: themeCssSelector is a function, which inline config can't serialize.
    expressiveCode(),
    react(),
    sitemap({
      // Search and the tags with too few articles say noindex.
      filter: (page) => !readPage(new URL(page).pathname).includes('<meta name="robots" content="noindex"'),
      serialize: (item) => ({ ...item, lastmod: getLastModified(new URL(item.url).pathname) }),
    }),
    preloadAssets,
  ],
  vite: {
    plugins: [tailwindcss()],
    build: {
      rolldownOptions: {
        output: {
          // One shared chunk for the router, prefetch and the small helpers the
          // header, search page and share buttons import, instead of several tiny requests.
          codeSplitting: {
            groups: [
              {
                name: 'router',
                test: (id) => /\/astro\/(?:dist|virtual-modules)\/(?:transitions|prefetch)/.test(id)
                  || id.endsWith('astro:transitions/client')
                  || id.endsWith('/src/lib/haptics.ts')
                  || id.endsWith('/src/lib/search-layout.ts'),
                priority: 1,
              },
            ],
          },
        },
      },
    },
  },
});
