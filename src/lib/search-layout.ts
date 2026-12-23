/**
 * Back, Forward and reload restore the scroll position before the search results are in, and Pagefind
 * then fills in only the rows near the screen. The search page remembers how tall the results and each
 * row were: the section keeps that height until its rows exist, and an unfilled row keeps its own.
 */
export interface SearchLayout {
  height: number;
  rows: number[];
}

// The search page's inline script reads the same key on a reload.
const layoutKey = (query: string) => `search-layout:${innerWidth}:${query}`;

export function savedLayout(query: string): SearchLayout | null {
  try {
    return JSON.parse(sessionStorage.getItem(layoutKey(query)) ?? 'null');
  } catch {
    return null;
  }
}

export function saveLayout(query: string, layout: SearchLayout): void {
  try {
    sessionStorage.setItem(layoutKey(query), JSON.stringify(layout));
  } catch {
    // Without storage the results still work; only the position falls short.
  }
}

export function reserveHeight(page: Document, layout?: SearchLayout | null): void {
  const section = page.getElementById('article-search');
  if (section) section.style.minHeight = layout ? `${layout.height}px` : '';
}

let initialized = false;

/** Runs on every page: Back can reach the search page from one that never loaded its script. */
export function initSearchLayout(): void {
  if (initialized) return;
  initialized = true;

  document.addEventListener('astro:before-swap', (event) => {
    if (event.navigationType !== 'traverse') return;
    const query = event.to.searchParams.get('q')?.trim();
    if (query) reserveHeight(event.newDocument, savedLayout(query));
  });
}
