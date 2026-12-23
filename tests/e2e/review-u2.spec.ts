import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { correctQuery, inTitle, matchingSection, wordList } from '../../src/lib/search-query';
import { scrollSettled } from './scroll';

const WSL = '/blog/windows-subsystem-for-linux-wsl/';
const CRYPTO = '/blog/noobs-point-of-view-on-cryptocurrency/';
const STORAGE = '/blog/guide-to-computer-storage/';

const field = (page: Page) => page.locator('pagefind-input input');
const summary = (page: Page) => page.locator('.pf-summary');
const topics = (page: Page) => page.getByRole('region', { name: 'Or pick a topic' });
const links = (page: Page) => page.locator('.pf-result-link');
const isTouch = () => test.info().project.name.startsWith('mobile');

/** Types a query and waits for its own answer: the last one's summary may still be there. */
async function ask(page: Page, query: string) {
  await field(page).fill('');
  await expect(summary(page)).toBeEmpty();
  await field(page).fill(query);
  await expect(summary(page)).toHaveText(/^(\d+ results? for|No results for|Nothing mentions|Showing results for)/);
}

async function expectFirst(page: Page, query: string, path: string) {
  await ask(page, query);
  await expect(links(page).first(), query).toHaveAttribute('href', new RegExp(`^${path}(#|$)`));
}

test('words no article uses find nothing, and the topics come back', async ({ page }) => {
  await page.goto('/search/');
  for (const word of ['docker', 'kubernetes', 'typescript', 'prometheus', 'zzxxqq', 'wi-fi', 'C++']) {
    await ask(page, word);
    await expect(summary(page)).toHaveText(`Nothing mentions ${word}.`);
    await expect(page.locator('.pf-result')).toHaveCount(0);
    await expect(topics(page)).toBeVisible();
    await expect(field(page)).toHaveValue(word);
  }
  await ask(page, 'WSL');
  await expect(topics(page)).toBeHidden();
});

test('misspelt words find what was meant, and say so', async ({ page }) => {
  await page.goto('/search/');
  for (const [typed, meant, path] of [
    ['ubunto', 'ubuntu', WSL],
    ['wls', 'wsl', WSL],
    ['linx', 'linux', WSL],
    ['bitcon', 'bitcoin', CRYPTO],
    ['cryptocurency', 'cryptocurrency', CRYPTO],
  ] as const) {
    await expectFirst(page, typed, path);
    await expect(summary(page)).toHaveText(`Showing results for ${meant}.`);
    await expect(field(page)).toHaveValue(typed);
    await expect(page).toHaveURL(new RegExp(`\\?q=${typed}$`));
  }
  await expectFirst(page, 'Docker on Windows', WSL);
  await expect(summary(page)).toHaveText('Nothing mentions Docker. Showing results for windows.');
});

test('questions, phrases and other endings find their article', async ({ page }) => {
  await page.goto('/search/');
  for (const [query, path] of [
    ['how to install ubuntu on windows', WSL],
    ['install ubuntu on windows', WSL],
    ['dual boot', WSL],
    ['"dual boot"', WSL],
    ['installing', WSL],
    ['installation', WSL],
    ['ssd vs hdd', STORAGE],
    ['nvme speed', STORAGE],
    ['drives', STORAGE],
    ['hard drive', STORAGE],
    ['e-sim', '/blog/features-that-are-nice-to-have-e1-mobile-madness/'],
  ] as const) {
    await expectFirst(page, query, path);
    await expect(summary(page)).toHaveText(new RegExp(`^\\d+ results? for ${query}$`));
  }
});

test('odd queries neither fail, run as HTML nor widen the page', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('dialog', (dialog) => {
    errors.push('dialog');
    void dialog.dismiss();
  });
  await page.goto('/search/');
  const added = page.locator('#article-search').locator('script, img');
  const own = await added.count();
  for (const query of ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '%', '🎉', 'a', '[$&](', 'x'.repeat(300)]) {
    await ask(page, query);
    await expect(added).toHaveCount(own);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), query).toBeLessThanOrEqual(0);
  }
  expect(errors).toEqual([]);
});

test('a match in the text shows its words marked', async ({ page }) => {
  await page.goto('/search/?q=dual+boot');
  const excerpt = page.locator('.pf-result-excerpt').first();
  for (const word of ['dual', 'boot']) await expect(excerpt.locator('mark', { hasText: word }).first()).toBeVisible();
  // Nothing marked is cut off.
  expect(await excerpt.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(0);
  await expect(links(page).first()).toHaveAttribute('href', new RegExp(`^${WSL}#.+`));
});

// On Android this needs the code blocks' styles in the page: from a file they arrive after the router has scrolled.
test('a match in the text opens at its section', async ({ page }) => {
  await page.goto('/search/?q=dual+boot');
  await links(page).first().click();
  await expect(page).toHaveURL(new RegExp(`${WSL}#.+`));
  await expect(page.locator('article h1')).toBeAttached();
  await scrollSettled(page);
  await expect(page.locator('.article-prose p', { hasText: 'dual boot' }).first()).toBeInViewport();
});

test('a match in the title or the tags keeps the description and opens the top', async ({ page }) => {
  await page.goto('/search/?q=WSL');
  const result = page.locator('.pf-result', { hasText: 'Windows Subsystem for Linux (WSL)' });
  await expect(result.locator('.pf-result-link')).toHaveAttribute('href', WSL);
  await expect(result.locator('.pf-result-excerpt')).toHaveText(/^An introduction to WSL/);
  await expectFirst(page, 'bitcoin', CRYPTO);
  await expect(links(page).first()).toHaveAttribute('href', CRYPTO);
  await expect(page.locator('.pf-result-excerpt').first()).toHaveText(/^A skeptical beginner/);
});

test('without the word list, search still works as typed', async ({ page }) => {
  await page.route('**/search-words.json', (route) => route.abort());
  await page.goto('/search/?q=WSL');
  await expect(links(page).first()).toHaveAttribute('href', new RegExp(`^${WSL}`));
  await expect(summary(page)).toHaveText(/^\d+ results? for WSL$/);
});

test('a slow word list never brings back an older query', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/search-words.json', async (route) => {
    await held;
    await route.continue();
  });
  const asked = page.waitForRequest('**/search-words.json');
  await page.goto('/search/?q=bitcoin');
  await asked;
  await field(page).fill('ubunto');
  await expect(page).toHaveURL(/\?q=ubunto$/);
  release();
  await expect(summary(page)).toHaveText('Showing results for ubuntu.');
  await expect(links(page).first()).toHaveAttribute('href', new RegExp(`^${WSL}`));
  await expect(field(page)).toHaveValue('ubunto');
});

test('when search cannot load there is one message, and trying again recovers', async ({ page }) => {
  await page.route('**/pagefind/**', (route) => route.abort());
  await page.goto('/search/?q=WSL');
  await expect(summary(page)).toHaveText('Search did not load. Try again');
  await expect(page.locator('.pf-error')).toHaveCount(0);
  await expect(topics(page)).toBeVisible();

  await page.unroute('**/pagefind/**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(links(page).first()).toHaveAttribute('href', WSL);
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await expect(field(page)).toHaveValue('WSL');
});

test('an index that cannot be read gives the same message', async ({ page }) => {
  await page.route(/\.pagefind$|\.pf_meta$|pagefind-entry\.json/, (route) => route.abort());
  await page.goto('/search/?q=WSL');
  await expect(summary(page)).toHaveText('Search did not load. Try again');
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the search page points to the blog and the tags', async ({ page }) => {
    await page.goto('/search/');
    const fallback = page.locator('pagefind-input');
    await expect(fallback).toContainText('If search does not load');
    await expect(fallback.getByRole('link', { name: 'blog' })).toBeVisible();
    await expect(fallback.getByRole('link', { name: 'tags' })).toBeVisible();
  });
});

test('a blocked script leaves the links, and the field takes their place without a jump', async ({ page }) => {
  await page.route(/\/_astro\/search\.[^/]+\.js/, (route) => route.abort());
  await page.goto('/search/');
  await expect(page.locator('pagefind-input').getByRole('link', { name: 'blog' })).toBeVisible();
  const top = () => page.locator('.search-topics').evaluate((node) => node.getBoundingClientRect().top);
  const before = await top();
  await page.unroute(/\/_astro\/search\.[^/]+\.js/);
  await page.reload();
  await expect(field(page)).toBeVisible();
  await expect(page.locator('.search-fallback')).toHaveCount(0);
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the search field's edge reaches 3:1 and Clear uses the site's font (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/search/');
    await expect(field(page)).toBeVisible();
    const contrasts = await field(page).evaluate((input) => {
      const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      const luminance = (colour: string) => {
        context.fillStyle = colour;
        context.fillRect(0, 0, 1, 1);
        const [red, green, blue] = [...context.getImageData(0, 0, 1, 1).data].map((value) => {
          const part = value / 255;
          return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
      };
      const style = getComputedStyle(input);
      const edge = luminance(style.borderTopColor);
      return [style.backgroundColor, getComputedStyle(document.body).backgroundColor].map((ground) => {
        const other = luminance(ground);
        return (Math.max(edge, other) + 0.05) / (Math.min(edge, other) + 0.05);
      });
    });
    for (const contrast of contrasts) expect(contrast).toBeGreaterThanOrEqual(3);
    await field(page).fill('WSL');
    await expect(page.locator('.pf-input-clear')).toBeVisible();
    await expect(page.locator('.pf-input-clear')).toHaveCSS('font-family', /Instrument Sans/);
  });
}

test('Enter puts a phone keyboard away and leaves a desktop field alone', async ({ page }) => {
  await page.goto('/search/');
  await field(page).fill('WSL');
  await field(page).press('Enter');
  if (isTouch()) await expect(field(page)).not.toBeFocused();
  else await expect(field(page)).toBeFocused();
  await expect(links(page).first()).toBeVisible();
  await expect(field(page)).toHaveValue('WSL');
});

test('a phone on its side shows results higher up', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/search/?q=WSL');
  await expect(links(page).first()).toBeVisible();
  await expect(page.locator('.search-intro')).toBeHidden();
  expect((await page.locator('.pf-result').first().boundingBox())!.y).toBeLessThan(300);
});

test('the word list is asked for on the search page only, once it is used', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  const searchRequests = () => requests.filter((path) => /^\/(search-words|pagefind)/.test(path));
  await page.goto('/');
  await page.goto('/blog/');
  await page.goto('/search/');
  await expect(field(page)).toHaveAttribute('name', 'q');
  expect(searchRequests()).toEqual([]);
  await field(page).focus();
  await expect.poll(searchRequests).toContain('/search-words.json');
});

test('query correction keeps to the words it knows', () => {
  const known = wordList('Do the docks reach Linux? Links. Installed drives, storage, don’t and Café types; can’t reach the just note.');
  expect(known).toEqual(expect.arrayContaining(['cafe', 'dont', 'linux', 'installed']));
  const words = (typed: string) => correctQuery(typed, known).words;
  // The start of a known word counts, for someone still typing; the reverse never does.
  expect(words('stor')).toEqual(['stor']);
  expect(correctQuery('Docker', known)).toEqual({ words: [], corrected: false, missing: ['Docker'] });
  expect(words('typescript')).toEqual([]);
  // Another ending is the same word, and nothing to report.
  expect(correctQuery('installation', known)).toEqual({ words: ['installed'], corrected: false, missing: [] });
  // Terms stay whole: their parts would find "with" for "wi-fi". A hyphen between two known words is no matter.
  const terms = wordList('With eSIM, an embedded-SIM, move 2 hard drives');
  for (const term of ['wi-fi', 'm.2', 'C++', 'co-op']) expect(correctQuery(term, terms), term).toEqual({ words: [], corrected: false, missing: [term] });
  expect(correctQuery('e-sim', terms).words).toEqual(['esim']);
  expect(correctQuery('embedded-sim', terms).words).toEqual(['embeddedsim']);
  expect(correctQuery('hard-drive', terms).words).toEqual(['hard', 'drive']);
  // Results stay while the last part is being typed.
  expect(correctQuery('hard-dr', terms).words).toEqual(['hard', 'dr']);
  expect(correctQuery('hard-dr disks', terms).missing).toEqual(['hard-dr', 'disks']);
  // Other forms of a short word.
  for (const [typed, found] of [['gaming', 'game'], ['selling', 'sells'], ['calling', 'call'], ['setting', 'set'], ['used', 'use'], ['ssds', 'ssd'], ['give', 'giving'],
    ['fixes', 'fix'], ['misses', 'miss'], ['buses', 'bus'], ['ending', 'end'], ['acting', 'act'], ['owned', 'own'],
    ['stories', 'story'], ['copying', 'copy'], ['displays', 'displayed'], ['movies', 'movie']] as const) {
    expect(correctQuery(typed, [found]).words, typed).toEqual([found]);
  }
  for (const [typed, other] of [['busy', 'bus'], ['noting', 'not'], ['bring', 'bree'], ['string', 'stir'], ['stories', 'store'], ['party', 'parts']] as const) {
    expect(correctQuery(typed, [other]).words, typed).toEqual([]);
  }
  // Short words with the same beginning are not: "note" is not "not", and "news" for "new" is worth saying.
  expect(correctQuery('note', ['not'])).toEqual({ words: [], corrected: false, missing: ['note'] });
  expect(correctQuery('news', ['new'])).toEqual({ words: ['new'], corrected: true, missing: [] });
  // A letter left out, two swapped, and a wrong one in a longer word.
  expect(words('linx')).toEqual(['linux']);
  expect(words('lniux')).toEqual(['linux']);
  expect(words('storege')).toEqual(['storage']);
  // Short words that are only alike are different words.
  expect(correctQuery('react jest node', known).missing).toEqual(['react', 'jest', 'node']);
  // Question words count only when there is nothing else.
  expect(words('how to do the café')).toEqual(['cafe']);
  expect(words('do the')).toEqual(['do', 'the']);
  for (const nothing of ['', '%', '🎉', '<>']) {
    expect(correctQuery(nothing, known)).toEqual({ words: [], corrected: false, missing: [] });
  }
});

test('a result opens the section that marks the most of the words', () => {
  const sections = [
    { url: '#boot', excerpt: 'slow to <mark>boot</mark> and <mark>boot,</mark>', locations: [1, 2, 3] },
    { url: '#both', excerpt: 'use <mark>dual</mark> <mark>boot</mark>', locations: [4, 5] },
    { url: '#none', excerpt: 'neither' },
  ];
  expect(matchingSection(sections)?.url).toBe('#both');
  expect(matchingSection([sections[2]!])).toBeUndefined();
  expect(matchingSection()).toBeUndefined();
  // Words in an address do not choose the section.
  const address = { url: '#shop', excerpt: 'see <mark>https://example.com/internal-hard-drive</mark> or example.com/<mark>hard</mark>-<mark>drive</mark>/', locations: [1, 2, 3] };
  expect(matchingSection([address])).toBeUndefined();
  expect(matchingSection([address, { url: '#disk', excerpt: 'a <mark>drive</mark>' }])?.url).toBe('#disk');
  expect(inTitle(['linux', 'windows'], 'Windows Subsystem for Linux (WSL)')).toBe(true);
  expect(inTitle(['linux', 'ubuntu'], 'Windows Subsystem for Linux (WSL)')).toBe(false);
});

test('the word list holds words only, each once', () => {
  const words: string[] = JSON.parse(readFileSync('dist/search-words.json', 'utf8'));
  expect(words.length).toBeGreaterThan(100);
  expect(new Set(words).size).toBe(words.length);
  expect(words.filter((word) => !/^[\p{L}\p{N}]+[+#]*$/u.test(word) || word === 'nbsp')).toEqual([]);
});
