import { navigate } from 'astro:transitions/client';
import { isKeyboardClick } from '@/lib/focus-return';
import { isSearchFailure } from '@/lib/navigation-status';

/**
 * Opens Search ready to type in: from Ctrl/Cmd+K, and from the Search link by mouse or keyboard. A tap
 * leaves the field alone, so no on-screen keyboard covers the page. What is typed before the field has
 * focus is kept and put in it.
 */
const searchField = () => document.querySelector<HTMLInputElement>('pagefind-input input');

/** The text typed while Search opens; undefined when it is not opening. */
let typed: string | undefined;
/** How long to keep the keys when Search neither opens nor fails. */
const PATIENCE = 15_000;
let patience = 0;
/** Counts the times Search was asked for, to tell the latest from one it replaced. */
let requests = 0;

function openSearch(link: HTMLElement | null): void {
  typed ??= '';
  requests += 1;
  clearTimeout(patience);
  patience = window.setTimeout(() => (typed = undefined), PATIENCE);
  // Naming the search link as the source gives the shortcut the same pending feedback as a tap.
  navigate('/search/', { info: { focusSearch: true }, sourceElement: link ?? undefined }).catch((error) => {
    typed = undefined;
    throw error;
  });
}

function collect(event: KeyboardEvent): void {
  if (typed === undefined || event.isComposing) return;
  // AltGr types characters such as "@", and Windows reports it as Ctrl+Alt.
  if ((event.ctrlKey || event.metaKey || event.altKey) && !event.getModifierState('AltGraph')) return;
  if (event.key === 'Escape') {
    typed = '';
    return;
  }
  if (event.key.length === 1) typed += event.key;
  else if (event.key === 'Backspace') typed = typed.slice(0, -1);
  // Enter after a query would follow whichever link still has focus on the old page.
  else if (event.key !== 'Enter' || !typed) return;
  event.preventDefault();
}

let initialized = false;

export function initSearchFocus(): void {
  if (initialized) return;
  initialized = true;

  document.addEventListener('keydown', (event) => {
    collect(event);
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'k') return;
    event.preventDefault();
    // Already on search: bring the field back with its query selected instead of reloading the page.
    const field = document.querySelector('[data-navigation-pending]') ? null : searchField();
    if (field) {
      field.focus();
      field.select();
      return;
    }
    openSearch(document.querySelector<HTMLElement>('[data-site-header] [data-search-link]'));
  });

  // WebKit calls the click of a tap a mouse click, so ask the press before it.
  let pointer = '';
  document.addEventListener('pointerdown', (event) => (pointer = event.pointerType), { capture: true });
  document.addEventListener('click', (event) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-search-link]') : null;
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!isKeyboardClick(event) && pointer !== 'mouse') return;
    event.preventDefault();
    openSearch(link);
  }, { capture: true }); // Ahead of the router's own link handling, which skips prevented clicks.

  // Going anywhere else drops what was typed.
  document.addEventListener('astro:before-preparation', (event) => {
    if (!event.info?.focusSearch) {
      typed = undefined;
      return;
    }
    // A link within the page cancels the visit without another event. Asking for Search again cancels it
    // too, and keeps the text.
    const request = requests;
    event.signal.addEventListener('abort', () => {
      if (request === requests) typed = undefined;
    });
  });
  window.addEventListener('pagehide', () => (typed = undefined));

  // Scope focus to this navigation. A cancelled shortcut must not affect a later Search visit.
  document.addEventListener('astro:before-swap', (event) => {
    if (!event.info?.focusSearch) return;
    const search = event.newDocument.querySelector('pagefind-input');
    search?.setAttribute('data-focus-search', '');
    // An error page came instead.
    if (!search) typed = undefined;
  });
  window.addEventListener('error', (event) => {
    if (isSearchFailure(event)) typed = undefined;
  }, { capture: true });

  // Pagefind can replace the field while it loads, so find the one that got focus.
  document.addEventListener('focusin', (event) => {
    const field = searchField();
    if (typed === undefined || !field || event.target !== field) return;
    const text = typed;
    typed = undefined;
    if (!text) return;
    field.value += text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
