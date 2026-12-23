import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = (name) => fileURLToPath(new URL(`../../scripts/${name}`, import.meta.url));
const requests = new Map();
let folder;
let origin;
let server;

before(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'site-checks-'));
  await mkdir(path.join(folder, 'dist/blog/example'), { recursive: true });
  server = createServer((request, response) => {
    const count = (requests.get(request.url) ?? 0) + 1;
    requests.set(request.url, count);
    if (request.url === '/rss.xml') {
      response.end('<rss><channel><item><title>Example</title><link>https://example.com/blog/example/</link></item></channel></rss>');
    } else if (request.url === '/moved') {
      response.writeHead(301, { Location: '/fine' }).end();
    } else if (request.url === '/flaky') {
      response.writeHead(count === 1 ? 503 : 200).end();
    } else {
      response.writeHead(Number(request.url.match(/^\/status-(\d+)$/)?.[1] ?? 200)).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  await rm(folder, { recursive: true, force: true });
});

beforeEach(() => requests.clear());

/** Runs a script in the temporary folder and gives its exit code and output. */
const run = (name, ...args) => new Promise((resolve) => {
  execFile(process.execPath, [script(name), ...args], { cwd: folder }, (error, stdout, stderr) => {
    resolve({ code: error ? error.code : 0, output: stdout + stderr });
  });
});

async function checkLinks(...paths) {
  const links = paths.map((link) => `<a href="${origin}${link}">Link</a>`).join('');
  await writeFile(path.join(folder, 'dist/blog/example/index.html'), `<main>${links}<a href="/about/">About</a></main>`);
  const result = await run('check-external-links.mjs');
  const report = JSON.parse(await readFile(path.join(folder, 'link-report/external-links.json'), 'utf8'));
  return { ...result, report };
}

test('a dead link fails the link check and names its page', async () => {
  const { code, output } = await checkLinks('/fine', '/status-404');
  assert.equal(code, 1, output);
  assert.ok(output.includes(`dead: ${origin}/status-404 (404), on /blog/example/`), output);
  assert.equal(requests.get('/status-404'), 2, 'a dead link is tried twice');
});

test('refused, moved and briefly failing links do not fail the link check', async () => {
  const { code, output, report } = await checkLinks('/fine#part', '/moved', '/flaky', '/status-401', '/status-403', '/status-429');
  assert.equal(code, 0, output);
  assert.deepEqual(report.counts, { ok: 3, 'check by hand': 3 });
});

test('the live check fails when an unknown address does not answer 404', async () => {
  const { code, output } = await run('check-live-site.mjs', origin);
  assert.equal(code, 1, output);
  assert.ok(output.includes('/no-such-page/ answered 200, expected 404'), output);
});
