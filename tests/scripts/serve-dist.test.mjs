import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const start = process.cwd();
let folder;
let server;

before(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'serve-dist-'));
  await mkdir(path.join(folder, 'dist'));
  await writeFile(path.join(folder, 'dist/404.html'), 'Not found');
  await writeFile(path.join(folder, 'dist/index.html'), 'Home');
  await writeFile(path.join(folder, 'dist/photo.jpeg'), 'picture');
  process.chdir(folder);
  ({ server } = await import('../../scripts/serve-dist.mjs'));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
});

after(async () => {
  server.close();
  process.chdir(start);
  await rm(folder, { recursive: true, force: true });
});

/** Sends the path untouched, where fetch would tidy it first. */
async function get(requestPath) {
  const [response] = await once(request({ port: server.address().port, host: '127.0.0.1', path: requestPath }).end(), 'response');
  response.resume();
  return response;
}

test('an address that cannot be decoded is refused and the server stays up', async () => {
  for (const address of ['/%', '//']) assert.equal((await get(address)).statusCode, 400, address);
  assert.equal((await get('/')).statusCode, 200);
  assert.equal((await get('/missing/')).statusCode, 404);
});

test('a .jpeg file is served as an image', async () => {
  assert.equal((await get('/photo.jpeg')).headers['content-type'], 'image/jpeg');
});
