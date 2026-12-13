/**
 * Scroll reveals, as on nirmalkatariya.com: content is visible by default, and only a block
 * approaching from below the fold gets a short, soft entrance. Anything already on screen when
 * the page appears is left still, so nothing fades in from blank on load or after navigation.
 */
const REVEAL_SELECTOR = '[data-reveal], [data-reveal-list] > *';

let observer: IntersectionObserver | undefined;

function setupReveals(): void {
  observer?.disconnect();
  observer = undefined;
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // The observer's first report describes the page as it appears; later ones mean scrolling.
  let settled = false;
  const reveal = new IntersectionObserver(
    (entries) => {
      let index = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const element = entry.target as HTMLElement;
        reveal.unobserve(element);
        // On screen when the page appears, or already in the upper half after a jump: leave it still.
        const { top } = entry.boundingClientRect;
        if (top < innerHeight * (settled ? 0.5 : 1)) continue;
        element.style.setProperty('--reveal-delay', `${Math.min(index++, 2) * 35}ms`);
        element.setAttribute('data-enter', '');
        element.addEventListener('animationend', () => element.removeAttribute('data-enter'), { once: true });
      }
      settled = true;
    },
    { rootMargin: '0px 0px 64px' },
  );
  document.querySelectorAll(REVEAL_SELECTOR).forEach((element) => reveal.observe(element));
  observer = reveal;
}

let initialized = false;

export function initMotion(): void {
  if (initialized) return;
  initialized = true;
  document.addEventListener('astro:page-load', setupReveals);
  document.addEventListener('astro:before-swap', () => observer?.disconnect());
}
