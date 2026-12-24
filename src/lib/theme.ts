import { haptic } from '@/lib/haptics';

/**
 * Catppuccin theme state, shared with nirmalkatariya.com's conventions: `data-theme`
 * on <html> is "latte" or "mocha", and an explicit choice is stored under the
 * "theme" localStorage key. The inline script in BaseLayout.astro applies it before
 * first paint; this module keeps it applied across client-side navigation,
 * follows live system changes while no choice is stored and choices made in other tabs, and drives the
 * header toggle.
 */
export type Theme = 'latte' | 'mocha';

const themeColors: Record<Theme, string> = { latte: '#eff1f5', mocha: '#1e1e2e' };

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'latte' ? 'latte' : 'mocha';
}

export function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem('theme');
    return value === 'latte' || value === 'mocha' ? value : null;
  } catch {
    return null;
  }
}

export function applyTheme(theme: Theme, doc: Document = document): void {
  doc.documentElement.dataset.theme = theme;
  for (const meta of doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) meta.content = themeColors[theme];
  for (const toggle of doc.querySelectorAll('[data-theme-toggle]')) {
    toggle.setAttribute('aria-pressed', String(theme === 'mocha'));
    // The icon shows the current theme; the tooltip says what a click does, as on the portfolio.
    toggle.setAttribute('title', theme === 'mocha' ? 'Switch to light theme' : 'Switch to dark theme');
  }
}

// On phones the view-transition snapshot covers the large viewport, including the strip under the
// collapsible URL bar, so innerHeight can be too short and leave a corner that snaps over at the end.
function snapshotSize(): { width: number; height: number } {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100lvh;visibility:hidden;pointer-events:none';
  document.body.append(probe);
  const { width, height } = probe.getBoundingClientRect();
  probe.remove();
  return { width: Math.max(width, innerWidth), height: Math.max(height, innerHeight) };
}

// While a view transition runs with the address bar shown, Chrome on Android places sticky elements as if
// the bar were hidden: that much higher, which takes the header off the screen. So they hold their place as
// relative elements until the reveal ends, and a scroll, which would carry them along, ends it.
const stickyParts = '.site-header, .toc-disclosure, .toc-rail, .inside-look';
let heldParts: HTMLElement[] = [];

function holdStickyParts(): void {
  const parts = [...document.querySelectorAll<HTMLElement>(stickyParts)]
    .filter((part) => getComputedStyle(part).position === 'sticky')
    .map((part) => ({ part, top: part.getBoundingClientRect().top }));
  if (!parts.length) return;
  for (const { part } of parts) Object.assign(part.style, { position: 'relative', top: '0px' });
  for (const { part, top } of parts) part.style.top = `${top - part.getBoundingClientRect().top}px`;
  heldParts = parts.map(({ part }) => part);
  window.addEventListener('scroll', endReveal, { once: true });
}

function releaseStickyParts(): void {
  window.removeEventListener('scroll', endReveal);
  for (const part of heldParts) Object.assign(part.style, { position: '', top: '' });
  heldParts = [];
}

function endReveal(): void {
  activeTransition?.skipTransition();
}

let activeTransition: ViewTransition | undefined;
let pageTransition: ViewTransition | undefined;
let requestedTheme: Theme | undefined;

/** Swaps the theme with nirmalkatariya.com's circular reveal, centred on the toggle. */
function setTheme(theme: Theme, origin: Element | null, persist = true): void {
  if (persist) {
    try {
      localStorage.setItem('theme', theme);
    } catch {
      // Storage can be blocked; the choice still applies to this page view.
    }
  }
  if (theme === currentTheme() && !activeTransition) return applyTheme(theme);
  requestedTheme = theme;

  const root = document.documentElement;
  // Colour transitions would otherwise all start at once and repaint every frame under the reveal.
  // A quick second toggle supersedes the first, so a stale swap or settle must not land late.
  const swap = () => {
    if (theme !== requestedTheme) return;
    root.classList.add('theme-switching');
    applyTheme(theme);
  };
  const settle = () => {
    if (theme !== requestedTheme) return;
    requestedTheme = undefined;
    root.classList.remove('theme-switching');
    releaseStickyParts();
  };

  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    swap();
    // Let one frame render the new theme with transitions held off, then release them.
    requestAnimationFrame(() => requestAnimationFrame(settle));
    return;
  }

  const rect = origin?.getBoundingClientRect();
  const { width, height } = snapshotSize();
  const x = rect ? rect.left + rect.width / 2 : width / 2;
  const y = rect ? rect.top + rect.height / 2 : 0;
  const radius = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
  // The large viewport is taller than the window only while an address bar takes some of it.
  if (height > innerHeight + 1) holdStickyParts();
  // Named page regions would otherwise cross-fade on their own instead of joining the reveal.
  root.classList.add('theme-switching');
  activeTransition?.skipTransition();
  const transition = document.startViewTransition(swap);
  activeTransition = transition;
  transition.ready.then(
    () => {
      if (activeTransition !== transition) return;
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        {
          // Same timing as nirmalkatariya.com: ~350ms on a phone, capped at 650ms on large screens.
          duration: Math.min(650, Math.max(350, 220 + radius * 0.2)),
          // Ease-out sine: moving from the first frame and slowing evenly.
          easing: 'cubic-bezier(0.61, 1, 0.88, 1)',
          pseudoElement: '::view-transition-new(root)',
        },
      );
    },
    () => {}, // Superseded transitions reject ready.
  );
  transition.finished.finally(() => {
    if (activeTransition !== transition) return;
    activeTransition = undefined;
    settle();
  });
}

function toggleTheme(origin: Element): void {
  setTheme((requestedTheme ?? currentTheme()) === 'mocha' ? 'latte' : 'mocha', origin);
}

/**
 * Does for an editable field what the press would have done, had a snapshot not taken it: a click sent by
 * script neither gives focus nor moves the caret. With Shift, which extends a selection, that one is left.
 */
function focusField(element: Element, { clientX, clientY, shiftKey }: MouseEvent): void {
  const field = element.closest<HTMLElement>('input, textarea, select, [contenteditable]');
  field?.focus({ preventScroll: true });
  if (shiftKey || !(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
  const caret = document.caretPositionFromPoint?.(clientX, clientY);
  // Fields without a text selection, such as checkboxes, have a null selectionStart.
  if (caret?.offsetNode === field && field.selectionStart !== null) field.setSelectionRange(caret.offset, caret.offset);
}

let initialized = false;

export function initTheme(): void {
  if (initialized) return;
  initialized = true;

  applyTheme(currentTheme());

  // ClientRouter copies the incoming page's <html> attributes, which carry no theme.
  document.addEventListener('astro:before-swap', (event) => {
    pageTransition = event.viewTransition;
    // Skipping a transition rejects this promise, which the browser would report as an error.
    pageTransition.ready?.catch(() => {});
    applyTheme(requestedTheme ?? currentTheme(), event.newDocument);
  });

  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  const systemTheme = () => (systemDark.matches ? 'mocha' : 'latte');
  systemDark.addEventListener('change', () => {
    if (!storedTheme()) setTheme(systemTheme(), null, false);
  });

  // Another tab changed the choice, or cleared storage (a null key).
  window.addEventListener('storage', (event) => {
    if (event.key === 'theme' || event.key === null) setTheme(storedTheme() ?? systemTheme(), null, false);
  });

  // While a view transition runs, for a page or a theme, its snapshots cover the page and <html> gets every
  // click. As on the shell site, pressing the button ends the transition and the click goes on to whatever
  // is under the pointer. The snapshots can outlast that by a moment, so then it waits for the end.
  const root = document.documentElement;
  const transitions = () => [activeTransition, pageTransition];
  document.addEventListener('pointerdown', ({ target }) => {
    if (target === root) transitions().forEach((transition) => transition?.skipTransition());
  });

  // Delegated so the toggle in each swapped-in header works without rebinding.
  document.addEventListener('click', (event) => {
    if (event.target === root && event.isTrusted) {
      const send = () => {
        const element = document.elementFromPoint(event.clientX, event.clientY);
        if (element === root) return false;
        if (element) focusField(element, event);
        element?.dispatchEvent(new MouseEvent('click', event));
        return true;
      };
      if (!send()) void Promise.allSettled(transitions().map((transition) => transition?.finished)).then(send);
      return;
    }
    const toggle = event.target instanceof Element ? event.target.closest('[data-theme-toggle]') : null;
    if (!toggle) return;
    haptic('toggle');
    toggleTheme(toggle);
  });
}
