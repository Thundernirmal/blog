import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { createGzip } from 'node:zlib';

const root = resolve('dist');
const port = Number(process.env.PORT ?? 4321);
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
};

export const server = createServer((request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? '/', `http://${request.headers.host}`).pathname);
  } catch {
    // An address such as "/%" cannot be decoded.
    response.writeHead(400).end('Bad request');
    return;
  }
  const relativePath = normalize(pathname).replace(/^[/\\]+/, '');
  let filePath = join(root, relativePath);

  if (!filePath.startsWith(`${root}${sep}`) && filePath !== root) {
    response.writeHead(403).end('Forbidden');
    return;
  }

  try {
    if (statSync(filePath).isDirectory()) filePath = join(filePath, 'index.html');
    if (!statSync(filePath).isFile()) throw new Error('Not a file');
  } catch {
    filePath = join(root, '404.html');
    response.statusCode = 404;
  }

  response.setHeader('Content-Type', mimeTypes[extname(filePath)] ?? 'application/octet-stream');
  // Match the production asset cache and negotiate compression for text responses.
  if (response.statusCode === 200 && pathname.startsWith('/_astro/')) {
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
  // As public/_headers does, so that a page fetched on hover serves the click.
  if (response.statusCode === 200 && filePath.endsWith('.html')) {
    response.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=600');
  }
  const file = createReadStream(filePath);
  if (/\.(html|css|js|json|xml|svg)$/.test(filePath)) {
    response.setHeader('Vary', 'Accept-Encoding');
    if (/\bgzip\b/.test(request.headers['accept-encoding'] ?? '')) {
      response.setHeader('Content-Encoding', 'gzip');
      file.pipe(createGzip()).pipe(response);
      return;
    }
  }
  file.pipe(response);
});

if (import.meta.main) server.listen(port, '127.0.0.1', () => {
  console.log(`Serving ${root} at http://127.0.0.1:${port}`);
});
