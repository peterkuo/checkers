import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { isAllowedPreviewFile } from './preview.mjs';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream'
};

async function checkRemoteUrl(baseUrl) {
  const expected = readFileSync(new URL('../version.js', import.meta.url), 'utf8').match(/RELEASE\s*=\s*'([^']+)'/)?.[1] || '';
  const target = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  const [home, ver, offline] = await Promise.all([
    fetch(target),
    fetch(target + 'version.js'),
    fetch(target + 'offline.html')
  ]);
  const issues = [];
  if (!home.ok) issues.push(`index HTTP ${home.status}`);
  if (!ver.ok) issues.push(`version.js HTTP ${ver.status}`);
  if (!offline.ok) issues.push(`offline.html HTTP ${offline.status}`);
  const verText = ver.ok ? await ver.text() : '';
  if (expected && !verText.includes(expected)) issues.push(`version mismatch: expected ${expected}`);
  if (issues.length) {
    console.error('FAIL pages-smoke:', issues.join('; '));
    process.exit(1);
  }
  console.log(`PASS pages-smoke: ${target} (${expected || 'ok'}, index/version/offline 200)`);
}

async function runBrowserSmoke() {
  let playwright;
  try {
    playwright = await import('playwright');
  } catch {
    console.error('FAIL smoke: playwright not installed. Run inside GitHub Actions or install playwright.');
    process.exit(1);
  }

  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (isAllowedPreviewFile(file)) {
      try {
        const data = await readFile(new URL('../' + file, import.meta.url));
        res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain; charset=utf-8' });
        res.end(data);
        return;
      } catch { /* fallthrough 404 */ }
    }
    res.writeHead(404).end();
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/`;
  const browser = await playwright.chromium.launch();
  const failures = [];
  const viewports = [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'mobile', width: 390, height: 844 }
  ];

  try {
    for (const vp of viewports) {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      page.on('console', msg => { if (msg.type() === 'error') failures.push(`[${vp.name}] console.error: ${msg.text()}`); });
      page.on('pageerror', err => failures.push(`[${vp.name}] pageerror: ${err.message}`));
      page.on('response', res => { if (res.status() >= 400) failures.push(`[${vp.name}] HTTP ${res.status()}: ${res.url()}`); });
      await page.goto(url, { waitUntil: 'networkidle' });
      const check = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        const board = document.getElementById('boardSvg')?.getBoundingClientRect();
        const helpBtn = document.getElementById('help')?.getBoundingClientRect();
        const shareBtn = document.getElementById('quickShareBtn')?.getBoundingClientRect();
        return {
          overflow,
          boardOk: Boolean(board && board.width > 200 && board.height > 200),
          helpOk: Boolean(helpBtn && helpBtn.width >= 44 && helpBtn.height >= 44),
          shareOk: Boolean(shareBtn && shareBtn.width >= 44 && shareBtn.height >= 44)
        };
      });
      if (check.overflow) failures.push(`[${vp.name}] horizontal overflow detected`);
      if (!check.boardOk) failures.push(`[${vp.name}] board not visible/sized`);
      if (!check.helpOk) failures.push(`[${vp.name}] help button < 44x44`);
      if (!check.shareOk) failures.push(`[${vp.name}] share button < 44x44`);
      await page.close();
    }

    // Core interaction + share + storage persistence check
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('console', msg => { if (msg.type() === 'error') failures.push(`[flow] console.error: ${msg.text()}`); });
    page.on('pageerror', err => failures.push(`[flow] pageerror: ${err.message}`));
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.selectOption('#levelSelect', '5');
    await page.reload({ waitUntil: 'networkidle' });
    const persisted = await page.evaluate(() => document.getElementById('levelSelect').value);
    if (persisted !== '5') failures.push(`[flow] level persistence failed: got ${persisted}`);
    await page.click('#quickShareBtn');
    const shareOpen = await page.evaluate(() => document.getElementById('notationDialog').open && !!document.getElementById('shareAppBtn'));
    if (!shareOpen) failures.push('[flow] share dialog or #shareAppBtn missing');
    await page.keyboard.press('Escape');
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }

  if (failures.length) {
    console.error(`FAIL smoke (${failures.length} issues):\n` + failures.join('\n'));
    process.exit(1);
  }
  console.log('PASS smoke: desktop(1280x800) + mobile(390x844), 0 console/pageerror, 0 HTTP>=400, 0 overflow, share+persist OK');
}

const urlFlag = process.argv.indexOf('--url');
if (urlFlag !== -1 && process.argv[urlFlag + 1]) {
  await checkRemoteUrl(process.argv[urlFlag + 1]);
} else {
  await runBrowserSmoke();
}
