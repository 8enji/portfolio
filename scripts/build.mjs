import { readFile, writeFile, mkdir, copyFile, readdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import { renderShell } from '../src/server/shell.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const context = vm.createContext({});
context.window = context;
for (const file of ['content.js', 'pages.js']) {
  vm.runInContext(await readFile(join(root, file), 'utf8'), context, { filename: file });
}
const { SITE, Portfolio: P } = context;
const template = await readFile(join(root, 'templates/index.html'), 'utf8');
const publicDir = join(root, 'dist/public');
await rm(publicDir, { recursive: true, force: true });
await mkdir(publicDir, { recursive: true });
// Only this directory is served. Source posts, backend code and runtime assets
// never become static files, even if they exist elsewhere in the checkout.
const assets = ['apple-touch-icon.png', 'crackle-mask.png', 'favicon.ico', 'favicon.svg',
  'grain-dark.png', 'grain-light.png', 'letterpress-mask.png', 'social-preview.png', 'social-preview.svg'];
for (const asset of assets) await copyFile(join(root, asset), join(publicDir, asset));
await mkdir(join(publicDir, 'fonts'), { recursive: true });
for (const font of await readdir(join(root, 'fonts'))) {
  if (/\.(?:otf|ttf|woff2?)$/.test(font)) await copyFile(join(root, 'fonts', font), join(publicDir, 'fonts', font));
}
const publicSite = { ...SITE, posts: {}, blog: { ...SITE.blog, items: [] } };
await writeFile(join(publicDir, 'content.js'), `window.SITE = ${JSON.stringify(publicSite).replace(/</g, '\\u003c')};\n`);
await copyFile(join(root, 'pages.js'), join(publicDir, 'pages.js'));
const routes = [...P.keys.map(key => ({ key })), { key: 'notfound' }];
for (const { key } of routes) {
  const meta = P.metadata(key);
  const pathname = key === 'notfound' ? '/404.html' : P.path(key);
  const html = renderShell(template, SITE, { key, title: meta.title, description: meta.description,
    pathname, robots: meta.robots, body: P.render(key) });
  const file = pathname.endsWith('/') ? pathname.slice(1) + 'index.html' : pathname.slice(1);
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), html);
  // Blog is always rendered by the database server. Its source HTML is only a
  // static teaser for the mobile stack; it must not shadow the live route.
  if (key !== 'blog') {
    await mkdir(dirname(join(publicDir, file)), { recursive: true });
    await writeFile(join(publicDir, file), html);
  }
}
// Retire former generated post pages without deleting their source/import data.
for (const slug of Object.keys(SITE.posts)) {
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) await rm(join(root, 'post', slug, 'index.html'), { force: true });
}
const staticUrls = P.keys.filter(key => key !== 'blog').map(key => SITE.url + P.path(key));
const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  staticUrls.map(url => `  <url><loc>${P.escape(url)}</loc></url>`).join('\n') + '\n</urlset>\n';
await writeFile(join(root, 'sitemap.xml'), xml);
const robots = `User-agent: *\nAllow: /\n\nSitemap: ${SITE.url}/sitemap.xml\n`;
await writeFile(join(root, 'robots.txt'), robots);
await writeFile(join(publicDir, 'robots.txt'), robots);
// The function bundle includes this file explicitly; dist/public never does.
await writeFile(join(root, 'dist/runtime.json'), JSON.stringify({ template, site: publicSite }));
console.log('Built static portfolio pages and private runtime assets; content pages and sitemap render at request time.');
