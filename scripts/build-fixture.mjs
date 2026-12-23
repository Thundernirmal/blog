import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// Builds the site with generated posts, to test what the few real ones cannot: pagination, drafts, bad
// frontmatter and an archive of one. All of it happens in a copy, in a temporary folder made here, and
// that folder is the only thing ever deleted. TMPDIR chooses where; it needs about 700 MB.
const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.PORT ?? 4417);
const DAY = 24 * 60 * 60 * 1000;
const TONES = ['pink', 'red', 'peach', 'yellow', 'green', 'teal', 'blue'];
const LEFT_OUT = new Set(['.git', '.astro', 'node_modules', 'dist', 'playwright-report', 'test-results', 'lighthouse-reports', 'blob-report', join('public', 'pagefind'), join('src', 'content', 'blog')]);

const work = await mkdtemp(join(tmpdir(), 'blog-fixture-'));
const content = join(work, 'src', 'content', 'blog');
const astro = join('node_modules', 'astro', 'bin', 'astro.mjs');

// Ctrl+C ends the command that is running, and the copy is then deleted as after any other failure.
const interrupted = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => interrupted.abort());

/** Runs a command in the copy and returns how it ended with everything it printed. */
function run(command, args, { signal, ...options } = {}) {
  return new Promise((resolve) => {
    let result;
    execFile(command, args, {
      cwd: work,
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
      signal: signal ? AbortSignal.any([signal, interrupted.signal]) : interrupted.signal,
      killSignal: 'SIGINT',
      ...options,
    }, (error, stdout, stderr) => {
      result = { ok: !error, output: `${stdout}${stderr}` };
    }).on('close', () => setImmediate(() => resolve(result)));
  });
}

async function must(command, args) {
  const { ok, output } = await run(command, args);
  if (!ok) throw new Error(interrupted.signal.aborted ? 'Interrupted' : `${command} ${args.join(' ')} failed:\n${output}`);
  return output;
}

function expectText(output, texts, what) {
  // Names every text that is missing, with all the output to read them against.
  const missing = texts.filter((text) => !output.includes(text));
  if (missing.length > 0) throw new Error(`${what}: expected ${missing.map((text) => `“${text}”`).join(' and ')} in\n${output}`);
}

/** Frontmatter is written as JSON, which is YAML too. A field set to undefined is left out. */
function post({ body = 'Some words about nothing in particular.', ...fields } = {}) {
  const data = {
    title: 'A generated note',
    description: 'A generated note that stands in for a real one.',
    publishedAt: '2024-01-01T00:00:00.000Z',
    ...fields,
  };
  const lines = Object.entries(data).filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}: ${value === null ? '' : JSON.stringify(value)}`);
  return `---\n${lines.join('\n')}\n---\n${body}\n`;
}

/** Replaces every post of a site in the copy. Keys are paths below src/content/blog. */
async function writePosts(posts, folder = content) {
  await rm(folder, { recursive: true, force: true });
  for (const [file, text] of Object.entries(posts)) {
    await mkdir(dirname(join(folder, file)), { recursive: true });
    await writeFile(join(folder, file), text);
  }
}

/** 78 published posts and a draft: eight archive pages, the last with eight posts. */
async function writeArchive() {
  const posts = {};
  const newest = Date.UTC(2025, 11, 1);
  for (let index = 0; index < 78; index += 1) {
    const slug = `note-${String(index + 1).padStart(2, '0')}`;
    posts[`${slug}/index.md`] = post({
      title: `Generated note ${index + 1}`,
      publishedAt: new Date(newest - index * 7 * DAY).toISOString(),
      // Twenty tags: the last is on one post only, so its page stays out of search.
      tags: index === 0 ? ['tag-20', 'tag-01'] : [`tag-${String((index % 19) + 1).padStart(2, '0')}`],
      tone: TONES[index % TONES.length],
      body: `Opening words of note ${index + 1}.\n\n## First part\n\nText.\n\n## Second part\n\nMore text, and [the note before](/blog/note-01/#first-part).`,
    });
  }
  posts['note-01/index.md'] = post({
    title: 'A generated note with a photograph',
    publishedAt: new Date(newest).toISOString(),
    updatedAt: new Date(newest + DAY).toISOString(),
    tags: ['tag-20', 'tag-01'],
    tone: 'pink',
    heroImage: './photo.png',
    heroAlt: 'A test card',
    body: 'Opening words.\n\n![A test card](./photo.png)\n\n## First part\n\nText.\n\n![The same test card](./photo.png)\n\n## Setup\n\nOnce.\n\n## Setup\n\nTwice, and [the second one](#setup-1).',
  });
  posts['note-02/index.md'] = post({
    title: 'A generated note that has neither photograph nor headings',
    publishedAt: new Date(newest - 7 * DAY).toISOString(),
    tags: ['tag-02'],
    tone: 'red',
  });
  posts['note-03/index.md'] = post({
    title: 'A generated note whose title goes on for much longer than any sensible title should, with Donaudampfschifffahrtsgesellschaftskapitän in it',
    publishedAt: new Date(newest - 14 * DAY).toISOString(),
    tags: ['tag-03', 'a-tag-with-a-remarkably-long-name-that-has-to-wrap-somewhere'],
    tone: 'peach',
    body: '## A heading that goes on for much longer than any sensible heading should, too\n\nText.',
  });
  // Two neighbours that never named a tone.
  posts['note-10/index.md'] = post({ title: 'Generated note 10', publishedAt: new Date(newest - 63 * DAY).toISOString(), tags: ['tag-10'] });
  posts['note-11/index.md'] = post({ title: 'Generated note 11', publishedAt: new Date(newest - 70 * DAY).toISOString(), tags: ['tag-11'] });
  posts['note-78/index.md'] = post({ title: 'Generated note 78', publishedAt: '2099-01-01', tags: ['tag-02'], tone: 'green' });
  posts['draft-note/index.md'] = post({
    title: 'Unfinished draft',
    draft: true,
    publishedAt: new Date(newest - DAY).toISOString(),
    tags: ['draft-only-tag'],
    tone: 'green',
    heroImage: './draft-photo.png',
    heroAlt: 'A test card',
    body: 'Not for readers yet.\n\n![A test card](./draft-photo.png)',
  });
  await writePosts(posts);
  await cp(join(work, 'public', 'og-default.png'), join(content, 'note-01', 'photo.png'));
  await cp(join(work, 'public', 'favicon.png'), join(content, 'draft-note', 'draft-photo.png'));
}

/** Posts that must stop the build, and what the message has to say. The file always has to be named. */
const REFUSED = {
  'an empty date': [{ 'empty-date/index.md': post({ publishedAt: null }) }, ['empty-date/index.md', 'publishedAt', 'Give a real date']],
  'an impossible date': [{ 'bad-date/index.md': post({ publishedAt: '2024-02-30' }) }, ['bad-date/index.md', 'publishedAt', 'Give a real date']],
  'an empty update date': [{ 'empty-update/index.md': post({ updatedAt: null }) }, ['empty-update/index.md', 'updatedAt', 'Give a real date']],
  'an unsafe slug': [{ 'bad-slug/index.md': post({ slug: 'My Post/2' }) }, ['bad-slug/index.md', 'Not a safe slug']],
  'an unsafe folder name': [{ 'My Post/index.md': post() }, ['My Post/index.md', 'cannot be its address']],
  'an unsafe tag': [{ 'bad-tag/index.md': post({ tags: ['fine', 'ci/cd'] }) }, ['bad-tag/index.md', 'Not a safe tag']],
  'two posts with one slug': [{ 'one/index.md': post({ slug: 'same' }), 'two/index.md': post({ slug: 'same' }) }, ['one/index.md', 'two/index.md', 'same slug']],
};

/** Loads the posts in a site of their own that has the real content config and nothing else, so several can run at once. */
async function expectRefused(name, [posts, texts]) {
  const site = join(work, 'refused', name.replaceAll(' ', '-'));
  await writePosts(posts, join(site, 'src', 'content', 'blog'));
  await cp(join(work, 'src', 'content.config.ts'), join(site, 'src', 'content.config.ts'));
  await writeFile(join(site, 'package.json'), '{ "type": "module" }');
  const { ok, output } = await run(process.execPath, [join(work, astro), 'sync', '--force'], { cwd: site });
  if (ok) throw new Error(`The build accepted ${name}`);
  expectText(output, texts, name);
  console.log(`✓ ${name} stops the build and names the file`);
}

/** Drafts show while writing: the development server serves them. */
async function expectDraftInDevelopment() {
  const stop = new AbortController();
  // An agent's terminal would put the server in the background without --ignore-lock.
  const server = run(process.execPath, [astro, 'dev', '--ignore-lock', '--host', '127.0.0.1', '--port', String(port)], { signal: stop.signal });
  try {
    const url = `http://127.0.0.1:${port}/blog/draft-note/`;
    const deadline = Date.now() + 60_000;
    let page;
    while (!page && Date.now() < deadline && !interrupted.signal.aborted) {
      page = await fetch(url).then(async (response) => ({ status: response.status, html: await response.text() }), () => undefined);
      if (!page) await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (page?.status !== 200 || !page.html.includes('Unfinished draft')) throw new Error(`The development server answered ${page?.status ?? 'nothing'} for a draft`);
  } finally {
    stop.abort();
    await server;
  }
  console.log('✓ the development server shows a draft');
}

try {
  console.log(`Copying the site to ${work}`);
  await cp(root, work, { recursive: true, filter: (source) => !LEFT_OUT.has(relative(root, source)) });
  await must('npm', ['ci', '--prefer-offline', '--no-audit', '--no-fund']);

  const cases = Object.entries(REFUSED);
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let next = cases.shift(); next; next = cases.shift()) await expectRefused(...next);
  }));

  // The smallest archive there can be. A heading of emoji has no address, which only shows when pages are built.
  await writePosts({ 'emoji/index.md': post({ body: '## 🎉\n\nText.' }) });
  const emoji = await run(process.execPath, [astro, 'build', '--force']);
  if (emoji.ok) throw new Error('The build accepted a heading with an empty id');
  expectText(emoji.output, ['emoji/index.md', '🎉'], 'a heading with an empty id');
  console.log('✓ a heading with an empty id stops the build and names the file');

  await writePosts({ 'only-note/index.md': post({ title: 'The only note' }) });
  await must(process.execPath, [astro, 'build', '--force']);
  await mkdir(join(work, 'single'));
  await rename(join(work, 'dist'), join(work, 'single', 'dist'));
  console.log('✓ a site with one plain post builds');

  await writeArchive();
  await expectDraftInDevelopment();
  const build = await must('npm', ['run', 'build']);
  const count = (await readdir(content)).length;
  expectText(build, ['note-78/index.md is dated 2099-01-01', 'note-10/index.md and src/content/blog/note-11/index.md are neighbours with the same tone, mauve'], 'warnings');
  const warnings = build.split('\n').filter((line) => line.includes('[blog]'));
  if (warnings.length !== 2) throw new Error(`Expected two warnings, got\n${warnings.join('\n')}`);
  console.log(`✓ ${count - 1} posts and a draft build, with a warning for a future date and one for a shared tone`);

  const tests = await run(process.execPath, [join('node_modules', '@playwright', 'test', 'cli.js'), 'test', '--config=playwright.fixture.config.ts', ...process.argv.slice(2)], {
    env: { ...process.env, PORT: String(port) },
  });
  console.log(tests.output);
  if (!tests.ok) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
