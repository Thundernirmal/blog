import { readFile, writeFile } from 'node:fs/promises';

/**
 * Lets Cloudflare Pages start the shared stylesheet and router chunk with the
 * home page's HTML response (and as Early Hints), instead of after parsing.
 * @type {import('astro').AstroIntegration}
 */
export const preloadAssets = {
  name: 'blog/preload-assets',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      const home = await readFile(new URL('index.html', dir), 'utf8');
      const css = home.match(/<link rel="stylesheet" href="(\/_astro\/[^"]+\.css)"/)?.[1];
      const entry = home.match(/<script type="module" src="(\/_astro\/ClientRouter[^"]+\.js)"/)?.[1];
      if (!css || !entry) throw new Error('preload-assets: missing home stylesheet or client router');

      // The router entry is a stub; its shared chunk would otherwise wait for it.
      const script = await readFile(new URL(entry.slice(1), dir), 'utf8');
      const chunk = script.match(/["']\.\/(router\.[\w-]+\.js)["']/)?.[1];
      const router = chunk ? `/_astro/${chunk}` : entry;
      // Pages keeps only the last rule for a path, so the link joins the rule that "/" already has.
      const headersFile = new URL('_headers', dir);
      const headers = await readFile(headersFile, 'utf8');
      const homeRule = '\n/\n';
      if (headers.split(homeRule).length !== 2) throw new Error('preload-assets: expected one rule for "/" in _headers');
      await writeFile(headersFile, headers.replace(
        homeRule,
        `${homeRule}  Link: <${css}>; rel=preload; as=style, <${router}>; rel=preload; as=script; crossorigin\n`,
      ));
    },
  },
};
