import { getPublishedPosts } from '@/lib/content';
import { formatDate } from '@/lib/dates';
import { wordList } from '@/lib/search-query';

/** The words the articles use. The search page checks a query against them (see src/lib/search-query.ts). */
export async function GET() {
  const text = (await getPublishedPosts()).flatMap(({ body = '', data }) => [
    data.title,
    data.description,
    formatDate(data.publishedAt),
    ...data.tags,
    // Code stays, as Pagefind indexes it. Pictures, link addresses, tags and entities are not on the page as words.
    body.replace(/!\[[^\]]*\]\([^)]*\)|\]\([^)]*\)|<[^>\s][^>]*>|&#?\w+;/g, ' '),
  ]);
  return Response.json(wordList(text.join('\n')));
}
