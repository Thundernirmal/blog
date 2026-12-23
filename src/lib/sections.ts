import type { ImageMetadata } from 'astro';
import { render } from 'astro:content';
import { getPostUrl, type BlogPost } from '@/lib/content';
import { getOpening, getPictureFiles } from '@/lib/home';

export interface NoteSection {
  name: string;
  url: string;
  /** How it begins, as plain text with its HTML entities left in place. */
  opening: string;
  picture?: ImageMetadata;
}

const pictures = import.meta.glob<ImageMetadata>('/src/content/blog/**/*.{avif,gif,jpeg,jpg,png,webp}', { eager: true, import: 'default' });

/** Smaller pictures are logos and icons, which blur when they fill a preview. */
const PICTURE_WIDTH = 480;

/** A post's own `##` sections with a look inside each, leaving out its list of references. */
export async function getNoteSections(post: BlogPost): Promise<NoteSection[]> {
  const { headings } = await render(post);
  // Everything after each <h2>, in the same order as the headings.
  const bodies = (post.rendered?.html ?? '').split(/<h2\b[^>]*>[\s\S]*?<\/h2>/).slice(1);
  const folder = `/${post.filePath?.replace(/[^/]+$/, '')}`;
  return headings
    .filter(({ depth }) => depth === 2)
    .map(({ slug, text }, index) => {
      const html = bodies[index] ?? '';
      return {
        // Some headings pad their brackets, "( Ubuntu )", which shows in a tight list.
        name: text.replace(/\(\s+|\s+\)/g, (bracket) => bracket.trim()),
        url: `${getPostUrl(post)}#${slug}`,
        opening: getOpening(html),
        picture: getPictureFiles(html).map((file) => pictures[folder + file]).find((picture) => picture && picture.width >= PICTURE_WIDTH),
      };
    })
    .filter(({ name }) => !/^references$/i.test(name));
}
