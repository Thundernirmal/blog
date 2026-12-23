import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Pagefind's script, worker and wasm keep their names between releases, and an old copy cannot read a
// new index. A folder per release keeps one that a browser still holds away from it.
const packageUrl = new URL('../node_modules/pagefind/', import.meta.url);
const { version, bin } = JSON.parse(readFileSync(new URL('package.json', packageUrl), 'utf8'));

execFileSync(
  process.execPath,
  [fileURLToPath(new URL(bin, packageUrl)), '--site', 'dist', '--output-subdir', `pagefind/${version}`],
  { stdio: 'inherit' },
);
