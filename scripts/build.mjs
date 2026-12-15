import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { buildAssets } from './build-assets.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
await buildAssets(root);
const { SITE, P, page } = await import('../src/server/shell.mjs');
export { P };
const routes = [...P.keys.filter(key => key !== 'blog'), 'notfound'];
for (const key of routes) {
  const html = page(key);
  const pathname = key === 'notfound' ? '/404.html' : P.path(key);
  const file = pathname.endsWith('/') ? pathname.slice(1) + 'index.html' : pathname.slice(1);
  await mkdir(dirname(root + file), { recursive: true });
  await writeFile(root + file, html);
}
await writeFile(root + 'robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE.url}/sitemap.xml\n`);
console.log(`Built ${routes.length} static pages. Blog and sitemap render at request time.`);
