// @ts-check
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

export default defineConfig({
  site: 'https://blog.nirmalkatariya.com',
  output: 'static',
  trailingSlash: 'always',
  // Warm ordinary links on hover. Search links opt out.
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  image: {
    layout: 'constrained',
    responsiveStyles: true,
  },
  markdown: {
    processor: unified({ rehypePlugins: [rehypeAccessibleTables] }),
  },
  integrations: [
    // Options live in ec.config.mjs: themeCssSelector is a function, which inline config can't serialize.
    expressiveCode(),
    react(),
    sitemap({
      filter: (page) => {
        const pathname = new URL(page).pathname;
        const isTagDetailPage = pathname.startsWith('/tags/') && pathname !== '/tags/';
        return pathname !== '/search/' && !isTagDetailPage;
      },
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
