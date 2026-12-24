import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { preparePreview } from './prepare-preview.mjs';

const ALLOW_RE = /^(index\.html|offline\.html|versions\.js|history\/(?:index\.json|v\d{3,}\.html)|LICENSE|download\.js|style\.css|config\.js|engine\.js|ai\.js|classics\.js|qr\.js|pvp\.js|app\.js|version\.js|locales\.js|site\.js|sitemap\.xml|sw\.js|manifest\.webmanifest|icons\/app-\d+\.png)$/;

export function isAllowedPreviewFile(file) {
  return ALLOW_RE.test(String(file || '').replace(/^\.?\//, ''));
}

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png'
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log('Preview', preparePreview());
  const port = Number(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 4192);
  const lanIndex = process.argv.indexOf('--lan');
  const host = lanIndex >= 0 && process.argv[lanIndex + 1] ? process.argv[lanIndex + 1] : '127.0.0.1';
  createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (isAllowedPreviewFile(file)) {
      try {
        const data = await readFile(new URL('../' + file, import.meta.url));
        res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' });
        res.end(data);
        return;
      } catch { /* Report missing assets below. */ }
    }
    res.writeHead(404).end();
  }).listen(port, host, () => console.log('http://' + host + ':' + port));
}
