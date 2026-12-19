/**
 * A folded section marked `data-keep-open` keeps its state with the history entry, so Back returns to
 * the link that was followed inside it. A fresh visit starts folded.
 */
let initialized = false;

export function initFoldState(): void {
  if (initialized) return;
  initialized = true;

  // The toggle event doesn't bubble, so it is caught on the way down.
  document.addEventListener('toggle', (event) => {
    if (!(event.target instanceof HTMLDetailsElement) || !event.target.matches('[data-keep-open]')) return;
    history.replaceState({ ...history.state, foldOpen: event.target.open }, '');
  }, true);

  // Opened in the incoming page itself: the router restores the scroll position as soon as it is in
  // place. This runs on every page, since Back can start from one that was loaded on its own.
  document.addEventListener('astro:before-swap', (event) => {
    if (event.navigationType !== 'traverse' || !history.state?.foldOpen) return;
    event.newDocument.querySelector('[data-keep-open]')?.setAttribute('open', '');
  });
}
