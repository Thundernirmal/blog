import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

// Draws the PNG files in public/ from their SVG sources, in a browser so that the site's own fonts are used.
const read = (path, encoding) => readFile(new URL(`../${path}`, import.meta.url), encoding);
const fontFace = async (family, path) => {
  const font = await read(`node_modules/@fontsource-variable/${path}`, 'base64');
  return `@font-face { font-family: "${family}"; font-weight: 100 900; src: url(data:font/woff2;base64,${font}); }`;
};
const fonts = await Promise.all([
  fontFace('Instrument Sans Variable', 'instrument-sans/files/instrument-sans-latin-wght-normal.woff2'),
  fontFace('JetBrains Mono Variable', 'jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2'),
]);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  // iOS rounds the corners of favicon.png itself and turns transparent ones black, so the page fills them.
  for (const [source, target, width, height] of [
    ['og-default.svg', 'og-default.png', 1200, 630],
    ['favicon.svg', 'favicon.png', 180, 180],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.setContent(`<style>
      ${fonts.join('\n')}
      body { margin: 0; background: #1e1e2e; }
      svg { display: block; width: ${width}px; height: ${height}px; }
    </style>${await read(`public/${source}`, 'utf8')}`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `public/${target}` });
    console.log(`public/${target}: ${width}x${height}`);
    await page.close();
  }
} finally {
  await browser.close();
}
