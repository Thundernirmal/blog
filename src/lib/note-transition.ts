/**
 * A note travels between pages: the book, photograph or Older/Newer cell that was followed grows into
 * its article's cover, and its title into the heading. Back returns it. Only that one note is named for
 * the view transition, so every other row and book simply fades with its page.
 */
const articleSlug = ({ pathname }: URL) => /^\/blog\/([^/]+)\/$/.exec(pathname)?.[1];

function mark(page: Document, slug: string | undefined): void {
  for (const element of page.querySelectorAll('[data-travels]')) element.removeAttribute('data-travels');
  if (!slug) return;
  for (const kind of ['note', 'note-title']) {
    page.querySelector(`[data-${kind}="${CSS.escape(slug)}"]`)?.setAttribute('data-travels', '');
  }
}

let initialized = false;

export function initNoteTransition(): void {
  if (initialized) return;
  initialized = true;

  let slug: string | undefined;
  document.addEventListener('astro:before-preparation', (event) => {
    const [from, to] = [articleSlug(event.from), articleSlug(event.to)];
    // Between two articles the one being opened travels, from its Older/Newer cell. Going back, that cell
    // is usually far off screen, and a cover flying in from there would only distract.
    slug = from && to && event.navigationType === 'traverse' ? undefined : to ?? from;
    mark(document, slug);
  });
  document.addEventListener('astro:before-swap', (event) => mark(event.newDocument, slug));
}
