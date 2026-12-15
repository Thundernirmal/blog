import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { launch } from 'chrome-launcher';
import lighthouse from 'lighthouse';
import desktop from 'lighthouse/core/config/desktop-config.js';
import { server } from './serve-dist.mjs';

const routes = ['/', '/blog/', '/blog/windows-subsystem-for-linux-wsl/', '/tags/', '/about/', '/search/', '/tags/wsl/'];
// Search and thin tag archives deliberately opt out of indexing (covered in site.spec.ts).
const noindex = new Set(['/search/', '/tags/wsl/']);
const directory = 'lighthouse-reports';
await mkdir(directory, { recursive: true });
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;
let chrome;
try {
  chrome = await launch({ chromePath: process.env.CHROME_PATH || chromium.executablePath(), chromeFlags: ['--headless'] });
  for (const [device, config] of [['mobile', undefined], ['desktop', desktop]]) {
    for (const route of routes) {
      const name = device + '-' + (route.slice(1, -1).replaceAll('/', '-') || 'home');
      // A single slow shared runner should not decide the result. Only repeat
      // below-budget measurements, then require two of the three to pass.
      const performance = [];
      let runs = 1;
      for (let attempt = 1; attempt <= runs; attempt++) {
        const { lhr, report } = await lighthouse(origin + route, {
          port: chrome.port,
          output: 'html',
          logLevel: 'error',
          skipAudits: noindex.has(route) ? ['is-crawlable'] : [],
        }, config);
        const suffix = attempt === 1 ? '' : `-${attempt}`;
        await writeFile(`${directory}/${name}${suffix}.html`, report);
        if (lhr.runtimeError) throw new Error(lhr.runtimeError.message);
        const scores = Object.fromEntries(Object.entries(lhr.categories).map(([id, category]) => [id, category.score]));
        console.log(device, route, scores, lhr.audits['largest-contentful-paint'].displayValue);
        performance.push(scores.performance);
        if (scores.performance < 0.95) runs = 3;
        for (const [id, category] of Object.entries(lhr.categories)) {
          if (id === 'performance' || category.score === 1) continue;
          const failures = category.auditRefs.filter(ref => ref.weight && (lhr.audits[ref.id].score ?? 1) < 1);
          console.error(id, failures.map(ref => ref.id));
          process.exitCode = 1;
        }
      }
      if (performance.filter(score => score < 0.95).length >= 2) {
        console.error(device, route, 'below the 95 performance budget', performance);
        process.exitCode = 1;
      }
    }
  }
} finally {
  server.close();
  chrome?.kill();
}
