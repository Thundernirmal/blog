import type { TransitionBeforePreparationEvent } from 'astro:transitions/client';

/** Sent on the document when the search box will not start. */
export const SEARCH_FAILED = 'search:failed';

const waitingBox = () => document.querySelector('pagefind-input:not(:defined)');

/**
 * Settles with the page's scripts, and fails when one is missing or throws. `astro:page-load` cannot tell: it
 * waits for the whole page, and the one of an article just left may come over the search page. Nor can a
 * script's own error event, as the router does not run a script again that it has tried.
 */
const pageScripts = () => Promise.all([...document.querySelectorAll<HTMLScriptElement>('script[type="module"][src^="/_astro/"]')]
  .map((script) => import(/* @vite-ignore */ script.src)));

let initialized = false;
let finishPending: (() => void) | undefined;

// Each callback owns one request. Aborts and late script loads from a previous
// navigation must never clear a newer message, even for repeated taps on one link.
function showProgress(label: string, link?: HTMLAnchorElement | null) {
  finishPending?.();
  const header = document.querySelector<HTMLElement>('[data-site-header]');
  const region = header?.querySelector<HTMLElement>('[data-navigation-status]');
  if (!header || !region) return;

  header.setAttribute('data-navigation-pending', '');
  region.textContent = `Loading ${label}…`;
  link?.setAttribute('aria-busy', 'true');
  const slow = window.setTimeout(() => {
    region.textContent = `Still loading ${label}…`;
  }, 8000);

  const finish = (error = '') => {
    if (finishPending !== finish) return;
    finishPending = undefined;
    clearTimeout(slow);
    link?.removeAttribute('aria-busy');
    header.removeAttribute('data-navigation-pending');
    region.textContent = error;
  };
  finishPending = finish;
  return finish;
}

export function initNavigationStatus(): void {
  if (initialized) return;
  initialized = true;

  document.addEventListener('astro:before-preparation', (rawEvent) => {
    const event = rawEvent as TransitionBeforePreparationEvent;
    if (event.defaultPrevented || event.signal.aborted) return;

    const link = event.sourceElement?.closest('a');
    const label = link?.closest('[data-site-header] nav')
      ? link.getAttribute('aria-label') || link.textContent?.replace(/\s+/g, ' ').trim()
      : undefined;
    const finish = showProgress(label || 'page', link);
    if (!finish) return;
    event.signal.addEventListener('abort', () => finish(), { once: true });

    // Astro handles a failed fetch with a full navigation. A thrown loader
    // instead leaves the current page visible, so clear its busy state.
    const loader = event.loader;
    event.loader = async () => {
      try {
        await loader();
      } catch (error) {
        finish(`Couldn't load ${label || 'the page'}. Try again.`);
        throw error;
      }
    };
  });

  document.addEventListener('astro:after-swap', () => {
    finishPending?.();
    // On the first Search visit the field still needs its route-specific script.
    if (!waitingBox()) return;
    const finish = showProgress('search');
    if (!finish) return;
    customElements.whenDefined('pagefind-input').then(() => finish());
    pageScripts().catch(() => {
      if (!waitingBox()) return;
      finish("Couldn't load search. Try again.");
      document.dispatchEvent(new Event(SEARCH_FAILED));
    });
  });

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) finishPending?.();
  });
}
