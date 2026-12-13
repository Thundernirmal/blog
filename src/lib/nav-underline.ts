/**
 * Slides the header's current-page underline from the old link to the new one as the router changes
 * page. The line stays inside the header and is never given its own view-transition snapshot: a
 * separate snapshot is placed in viewport coordinates, so on phones, where the header hides and
 * reveals with scrolling, it drifted vertically and could leave the frame while the header did not.
 *
 * Instead the old line's position is read in header-local coordinates just before the swap, and the
 * new line animates horizontally from there (translate and width only) inside the live new header,
 * which the header's own view-transition group shows in place without morphing.
 */

interface Geometry {
  left: number;
  width: number;
}

const selector = '[data-site-header] [data-nav-underline]';
const duration = 300; // --motion-nav, shared with nirmalkatariya.com.
const easing = 'cubic-bezier(0.16, 1, 0.3, 1)'; // --ease-out-expo.

/** The visible underline's left edge and width, relative to the header's navigation row. */
export function readUnderline(root: ParentNode = document): Geometry | undefined {
  const line = root.querySelector<HTMLElement>(selector);
  const navigation = line?.closest('nav');
  if (!line || !navigation || line.getClientRects().length === 0) return undefined;
  const lineBox = line.getBoundingClientRect();
  if (lineBox.width === 0) return undefined;
  return { left: lineBox.left - navigation.getBoundingClientRect().left, width: lineBox.width };
}

let previous: Geometry | undefined;
let initialized = false;

export function initNavUnderline(): void {
  if (initialized) return;
  initialized = true;

  // Read mid-slide too: a rapid second navigation starts from wherever the line is drawn now.
  document.addEventListener('astro:before-swap', () => {
    previous = readUnderline();
  });

  // after-swap runs before the incoming page is painted, so the line never shows at its end first.
  document.addEventListener('astro:after-swap', () => {
    const from = previous;
    previous = undefined;
    const line = document.querySelector<HTMLElement>(selector);
    const to = readUnderline();
    if (!from || !to || !line || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const shift = from.left - to.left;
    if (Math.abs(shift) < 0.5 && Math.abs(from.width - to.width) < 0.5) return;
    // Width rather than scaleX, so the 2px line stays crisp; no vertical component at all.
    line.animate(
      [
        { translate: `${shift}px 0`, width: `${from.width}px` },
        { translate: '0 0', width: `${to.width}px` },
      ],
      { duration, easing },
    );
  });
}
