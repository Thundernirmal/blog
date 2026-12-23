/** The words the home page builds from the posts. Nothing here imports Astro, so the tests can call it. */

interface Note {
  publishedAt: Date;
  originalUrl?: string;
}

/** "All 4 articles", or "1 article" when there is only one. */
export function countLabel(count: number, noun: string) {
  return count === 1 ? `1 ${noun}` : `All ${count} ${noun}s`;
}

/**
 * Once the newest note is over a year old, says when the notes were written and where they first
 * appeared. Undefined while the notes are recent, or when there are none.
 */
export function getArchiveLine(notes: Note[], now: Date) {
  const times = notes.map(({ publishedAt }) => publishedAt.getTime());
  const yearAgo = new Date(now);
  yearAgo.setUTCFullYear(now.getUTCFullYear() - 1);
  if (times.length === 0 || Math.max(...times) >= yearAgo.getTime()) return undefined;
  const [first, last] = [Math.min(...times), Math.max(...times)].map((time) => new Date(time).getUTCFullYear());
  const years = first === last ? `Notes from ${first}` : `Notes from ${first} to ${last}`;
  return notes.every(({ originalUrl }) => originalUrl) ? `${years}, first published on Medium.` : `${years}.`;
}

const OPENING_LENGTH = 320;

/** How a section begins, as plain text with its HTML entities left in place. */
export function getOpening(html: string) {
  let opening = '';
  for (const [block, tag] of html.matchAll(/<(p|li)\b[^>]*>[\s\S]*?<\/\1>/g)) {
    // A line break or a block inside an item parts two words. Inline tags, as in "<em>emph</em>asis", don't.
    const text = block.replace(/<\/?(?:br|div|li|ol|p|ul)\b[^>]*>/g, ' ').replace(/<[^>]+>/g, '').trim();
    if (!text || block.includes('image-caption')) continue;
    // Items of a list run on as a sentence.
    opening += ` ${text}${/[.,:;!?]$/.test(text) ? '' : tag === 'li' ? ',' : '.'}`;
    if (opening.length > OPENING_LENGTH) break;
  }
  return opening.replace(/\s+/g, ' ').replace(/ ([,.;:!?)])/g, '$1').trim().replace(/,$/, '');
}

/** The pictures a section shows, named from the note's own folder, whether written "./photo.jpg" or "photo.jpg". */
export function getPictureFiles(html: string) {
  return [...html.matchAll(/(?:"|&quot;|&#x22;)src(?:"|&quot;|&#x22;):(?:"|&quot;|&#x22;)(?:\.\/)?(.+?)(?:"|&quot;|&#x22;)/g)].map(([, file]) => file!);
}
