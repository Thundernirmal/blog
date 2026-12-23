import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { SITE } from '@/config';
import { getPostUrl, getPublishedPosts } from '@/lib/content';

export async function GET(context: APIContext) {
  const posts = await getPublishedPosts();
  const site = context.site ?? SITE.url;
  return rss({
    title: SITE.name,
    description: SITE.description,
    site,
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.publishedAt,
      link: getPostUrl(post),
      categories: post.data.tags,
      // RSS wants an email address in <author>, so the name goes in Dublin Core's element.
      customData: `<dc:creator>${SITE.author}</dc:creator>`,
    })),
    xmlns: { atom: 'http://www.w3.org/2005/Atom', dc: 'http://purl.org/dc/elements/1.1/' },
    customData: `<language>${SITE.language}</language><atom:link href="${new URL('/rss.xml', site)}" rel="self" type="application/rss+xml"/>`,
    // For whoever opens the address in a browser.
    stylesheet: '/feed.css',
  });
}
