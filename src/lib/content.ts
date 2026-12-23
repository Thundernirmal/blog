import { getCollection, type CollectionEntry } from 'astro:content';
import { POSTS_PER_PAGE } from '@/config';
import { getReadingTime } from '@/lib/reading-time';

export type BlogPost = CollectionEntry<'blog'>;

export function getPostSlug(post: BlogPost) {
  return post.data.slug ?? post.id.replace(/\/index$/, '');
}

export function getPostUrl(post: BlogPost) {
  return `/blog/${getPostSlug(post)}/`;
}

export function getPostReadingTime(post: BlogPost) {
  return getReadingTime(post.body);
}

let checked = false;

/** Says once per build what looks like a slip but is no reason to stop. Takes the posts newest first. */
function warnAboutPosts(posts: BlogPost[]) {
  if (checked) return;
  checked = true;
  posts.forEach((post, index) => {
    const { publishedAt, tone } = post.data;
    if (publishedAt.getTime() > Date.now()) {
      console.warn(`[blog] ${post.filePath} is dated ${publishedAt.toISOString()}, which is in the future. It is published now all the same.`);
    }
    const older = posts[index + 1];
    if (older?.data.tone === tone) {
      console.warn(`[blog] ${post.filePath} and ${older.filePath} are neighbours with the same tone, ${tone}. Give one another tone.`);
    }
  });
}

/** Every post but the drafts, newest first. The development server shows drafts too. */
export async function getPublishedPosts() {
  const posts = await getCollection('blog', ({ data }) => import.meta.env.DEV || !data.draft);
  posts.sort(
    (first, second) => second.data.publishedAt.getTime() - first.data.publishedAt.getTime(),
  );
  warnAboutPosts(posts);
  return posts;
}

/** The posts split into archive pages. There is always a first page, if an empty one. */
export function getArchivePages(posts: BlogPost[]) {
  return Array.from({ length: Math.max(1, Math.ceil(posts.length / POSTS_PER_PAGE)) }, (_, index) =>
    posts.slice(index * POSTS_PER_PAGE, (index + 1) * POSTS_PER_PAGE));
}

export function getTagCounts(posts: BlogPost[]) {
  const counts = new Map<string, number>();
  for (const post of posts) {
    for (const tag of post.data.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((first, second) => first.tag.localeCompare(second.tag));
}

/**
 * A few tags that show the archive's range: the most used first, then the ones their posts list
 * first, so one post's tags don't crowd out the rest.
 */
export function getFeaturedTags(posts: BlogPost[], limit: number) {
  const ranks = new Map<string, { count: number; place: number }>();
  for (const { data } of posts) {
    data.tags.forEach((tag, index) => {
      const rank = ranks.get(tag);
      ranks.set(tag, { count: (rank?.count ?? 0) + 1, place: Math.min(rank?.place ?? index, index) });
    });
  }
  return [...ranks]
    .sort(([firstTag, first], [secondTag, second]) =>
      second.count - first.count || first.place - second.place || firstTag.localeCompare(secondTag))
    .slice(0, limit)
    .map(([tag]) => tag);
}

export function getPostNeighbors(posts: BlogPost[], current: BlogPost) {
  const index = posts.findIndex((post) => post.id === current.id);
  return {
    newer: index > 0 ? posts[index - 1] : undefined,
    older: index >= 0 && index < posts.length - 1 ? posts[index + 1] : undefined,
  };
}
