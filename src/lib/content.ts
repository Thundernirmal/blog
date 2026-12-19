import { getCollection, type CollectionEntry } from 'astro:content';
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

export async function getPublishedPosts() {
  const posts = await getCollection('blog', ({ data }) => !data.draft);
  return posts.sort(
    (first, second) => second.data.publishedAt.getTime() - first.data.publishedAt.getTime(),
  );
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
