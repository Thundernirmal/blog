import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

// The importer works in the current folder, so a temporary one keeps it away from the real articles.
const start = process.cwd();
const realFetch = globalThis.fetch;
const feed = await readFile(new URL('medium-feed.xml', import.meta.url), 'utf8');
let folder;
let markdown;

before(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'import-medium-'));
  await mkdir(path.join(folder, 'scripts'));
  process.chdir(folder);
  // No network: the saved feed and a stand-in for each picture.
  globalThis.fetch = async (url) => String(url).includes('/feed/')
    ? new Response(feed)
    : new Response('picture', { headers: { 'content-type': 'image/png' } });
  const { main } = await import('../../scripts/import-medium.mjs');
  await main();
  markdown = await readFile('src/content/blog/a-sample-story/index.md', 'utf8');
});

after(async () => {
  globalThis.fetch = realFetch;
  process.chdir(start);
  await rm(folder, { recursive: true, force: true });
});

test('a heading keeps its level below the section it belongs to', () => {
  assert.deepEqual(markdown.match(/^#+ .*$/gm), [
    '## First section',
    '### A part of the first section',
    '## Second section',
  ]);
});

test('code keeps its lines, within one block and across neighbouring ones', () => {
  assert.deepEqual([...markdown.matchAll(/^```\w*\n([\s\S]*?)\n```$/gm)].map(([, code]) => code), [
    'cd /tmp\nls -la\nmake',
    'first\nsecond\nthird',
  ]);
});

test('dollar signs in a caption are copied as they are', () => {
  assert.ok(markdown.includes(`<span class="image-caption">Costs $&amp; and $1, $$ or $' more</span>`), markdown);
  assert.ok(markdown.includes(`![Costs $& and $1, $$ or $' more](./image-01.png)`), markdown);
  assert.ok(markdown.includes('![A plain picture](./image-02.png)'), markdown);
  assert.ok(!markdown.includes('MEDIUMFIGURE'), markdown);
});
