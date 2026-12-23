/**
 * The router swaps the page's elements, so Back would restore the scroll position but leave a keyboard
 * reader at the top of the page. A link followed by keyboard is remembered with its history entry, and
 * Back focuses it again. Mouse and touch are left as they are.
 */
interface FollowedLink {
  href: string;
  /** Its place among the page's links to the same address. */
  index: number;
}

const linksTo = (href: string) => [...document.querySelectorAll('a')].filter((link) => link.href === href);

/**
 * A click made by Enter, or by a screen reader, comes from no pointer. Firefox still counts it as one
 * press, and browsers whose clicks are plain mouse events have no pointer to name, so check both.
 */
export const isKeyboardClick = (event: MouseEvent) => event.detail === 0 || (event as PointerEvent).pointerId === -1;

let initialized = false;

export function initFocusReturn(): void {
  if (initialized) return;
  initialized = true;

  let keyboardLink: Element | null = null;
  let returnTo: FollowedLink | undefined;
  let lateLink: MutationObserver | undefined;

  // Listening on the window comes before every handler on the document that navigates.
  window.addEventListener('click', (event) => {
    keyboardLink = isKeyboardClick(event) && event.target instanceof Element ? event.target.closest('a') : null;
  }, { capture: true });

  document.addEventListener('astro:before-preparation', (event) => {
    const link = event.sourceElement;
    const followed = link instanceof HTMLAnchorElement && link === keyboardLink
      ? { href: link.href, index: linksTo(link.href).indexOf(link) }
      : undefined;
    keyboardLink = null;
    // Going back or forward, the browser has already moved on to the other entry.
    if (event.navigationType === 'traverse' || !history.state) return;
    if (followed || history.state.followed) history.replaceState({ ...history.state, followed }, '');
  });

  document.addEventListener('astro:before-swap', (event) => {
    lateLink?.disconnect();
    returnTo = event.navigationType === 'traverse' && event.direction === 'back' ? history.state?.followed : undefined;
  });

  document.addEventListener('astro:page-load', () => {
    const followed = returnTo;
    returnTo = undefined;
    if (!followed) return;
    /** Whether there is nothing left to wait for. Focus the reader has moved since stays where it is. */
    const restore = () => {
      if (document.activeElement !== document.body) return true;
      const link = linksTo(followed.href)[followed.index];
      link?.focus({ preventScroll: true });
      return Boolean(link);
    };
    if (restore()) return;
    // Search results arrive after their page does.
    lateLink = new MutationObserver((_, observer) => {
      if (restore()) observer.disconnect();
    });
    lateLink.observe(document.body, { childList: true, subtree: true });
  });
}
