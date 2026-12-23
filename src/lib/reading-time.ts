const WORDS_PER_MINUTE = 220;

/** Words of prose in a post's Markdown, without its code, links or images. */
export function countWords(markdown = '') {
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[[^\]]+\]\([^)]*\)/g, ' ')
    .replace(/[#>*_~\-|]/g, ' ');
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function getReadingTime(markdown = '') {
  return Math.max(1, Math.ceil(countWords(markdown) / WORDS_PER_MINUTE));
}
