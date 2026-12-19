import { readFileSync } from 'node:fs';
import { XMLParser } from 'fast-xml-parser';
import { formatDate } from '../../src/lib/dates';

export interface PublishedPost {
  title: string;
  path: string;
  /** As the site prints it, such as "June 2, 2020". */
  date: string;
  tags: string[];
}

/**
 * Every published post, newest first, read from the built feed. Tests take counts, titles and tags
 * from here, so publishing another article never breaks one.
 */
export function publishedPosts(): PublishedPost[] {
  const parser = new XMLParser({ isArray: (name) => name === 'item' || name === 'category', parseTagValue: false });
  const items: Record<string, any>[] = parser.parse(readFileSync('dist/rss.xml', 'utf8')).rss.channel.item ?? [];
  return items.map((item) => ({
    title: item.title,
    path: new URL(item.link).pathname,
    date: formatDate(new Date(item.pubDate)),
    tags: item.category ?? [],
  }));
}

/** How many posts carry each tag. */
export function tagCounts(posts = publishedPosts()) {
  const counts = new Map<string, number>();
  for (const tag of posts.flatMap((post) => post.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return counts;
}

/** The home shelf holds at most this many. */
export const SHELF_SIZE = 4;
