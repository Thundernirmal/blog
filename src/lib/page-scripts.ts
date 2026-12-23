/**
 * `astro:page-load` does not say which page it is for: when someone moves on while an article's scripts still
 * load, the article's event comes later, over the next page. So count the pages whose event is still to come.
 */
let loading = document.readyState === 'complete' ? 0 : 1;
document.addEventListener('astro:after-swap', () => (loading += 1));
document.addEventListener('astro:page-load', () => (loading = Math.max(0, loading - 1)));

/** Whether every page opened so far has run its scripts, or failed to load them. */
export const scriptsSettled = () => loading === 0;
